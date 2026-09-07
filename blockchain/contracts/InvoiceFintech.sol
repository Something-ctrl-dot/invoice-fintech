// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

contract InvoiceFintech {
    enum Status { Pending, Verified, Live, Funded, Paid }

    struct Invoice {
        bytes32 invoiceHash;
        uint256 amount;
        uint256 dueDate;
        address msme;
        Status status;
        uint256 totalInvested;
    }

    mapping(uint256 => Invoice) public invoices;
    mapping(uint256 => mapping(address => uint256)) public investments;
    mapping(uint256 => address[]) public invoiceInvestors;
    
    uint256 public invoiceCount;
    address public owner;

    event InvoiceRegistered(
        uint256 indexed invoiceId,
        bytes32 invoiceHash,
        uint256 amount,
        address indexed msme
    );
    event InvoiceVerified(uint256 indexed invoiceId);
    event InvoiceListedLive(uint256 indexed invoiceId);
    event Invested(
        uint256 indexed invoiceId,
        address indexed investor,
        uint256 amount
    );
    event PayoutDistributed(
        uint256 indexed invoiceId,
        uint256 totalPayout,
        bytes32 txHash
    );
    event PayoutWithLoss(
        uint256 indexed invoiceId,
        uint256 recoveryPercentage,
        uint256 totalRecovered
    );

    modifier onlyOwner() {
        require(msg.sender == owner, "Not owner");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    function registerInvoice(
        bytes32 _invoiceHash,
        uint256 _amount,
        uint256 _dueDate
    ) external returns (uint256) {
        invoiceCount++;
        invoices[invoiceCount] = Invoice({
            invoiceHash: _invoiceHash,
            amount: _amount,
            dueDate: _dueDate,
            msme: msg.sender,
            status: Status.Pending,
            totalInvested: 0
        });
        emit InvoiceRegistered(invoiceCount, _invoiceHash, _amount, msg.sender);
        return invoiceCount;
    }

    function verifyInvoice(uint256 _invoiceId) external onlyOwner {
        invoices[_invoiceId].status = Status.Verified;
        emit InvoiceVerified(_invoiceId);
    }

    function listLive(uint256 _invoiceId) external onlyOwner {
        require(invoices[_invoiceId].status == Status.Verified, "Not verified");
        invoices[_invoiceId].status = Status.Live;
        emit InvoiceListedLive(_invoiceId);
    }

    function invest(uint256 _invoiceId) external payable {
        Invoice storage inv = invoices[_invoiceId];
        require(inv.status == Status.Live, "Invoice not live");
        require(msg.value > 0, "Zero value");

        if (investments[_invoiceId][msg.sender] == 0) {
            invoiceInvestors[_invoiceId].push(msg.sender);
        }
        investments[_invoiceId][msg.sender] += msg.value;
        inv.totalInvested += msg.value;
        emit Invested(_invoiceId, msg.sender, msg.value);
    }

    function distributePayout(uint256 _invoiceId) external onlyOwner {
        Invoice storage inv = invoices[_invoiceId];
        require(inv.status == Status.Funded, "Not funded");
        inv.status = Status.Paid;

        bytes32 txHash = keccak256(
            abi.encodePacked(block.timestamp, _invoiceId, msg.sender)
        );
        emit PayoutDistributed(_invoiceId, inv.totalInvested, txHash);
    }

    function distributePayoutWithLoss(
        uint256 _invoiceId,
        uint256 _recoveryPercentage
    ) external onlyOwner {
        Invoice storage inv = invoices[_invoiceId];
        require(inv.status == Status.Funded, "Not funded");
        inv.status = Status.Paid;

        uint256 recovered = (inv.totalInvested * _recoveryPercentage) / 100;
        emit PayoutWithLoss(_invoiceId, _recoveryPercentage, recovered);
    }

    function fundInvoice(uint256 _invoiceId) external onlyOwner {
        require(invoices[_invoiceId].status == Status.Live, "Not live");
        invoices[_invoiceId].status = Status.Funded;
    }

    function getInvestors(uint256 _invoiceId) external view returns (address[] memory) {
        return invoiceInvestors[_invoiceId];
    }
}