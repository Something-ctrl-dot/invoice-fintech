const { ethers } = require("ethers");
const fs = require("fs");
const path = require("path");

const CONTRACT_ABI = [
  "function registerInvoice(bytes32 _invoiceHash, uint256 _amount, uint256 _dueDate) external returns (uint256)",
  "function verifyInvoice(uint256 _invoiceId) external",
  "function listLive(uint256 _invoiceId) external",
  "function fundInvoice(uint256 _invoiceId) external",
  "function distributePayout(uint256 _invoiceId) external",
  "function distributePayoutWithLoss(uint256 _invoiceId, uint256 _recoveryPercentage) external",
  "function invoiceCount() external view returns (uint256)",
  "event InvoiceRegistered(uint256 indexed invoiceId, bytes32 invoiceHash, uint256 amount, address indexed msme)",
  "event PayoutDistributed(uint256 indexed invoiceId, uint256 totalPayout, bytes32 txHash)",
  "event PayoutWithLoss(uint256 indexed invoiceId, uint256 recoveryPercentage, uint256 totalRecovered)"
];

class BlockchainService {
  constructor() {
    this.enabled = false;
    this.provider = null;
    this.contract = null;
    this.wallet = null;
    this.init();
  }

  init() {
    try {
      const addressPath = path.join(__dirname, "..", "contractAddress.json");
      if (!fs.existsSync(addressPath)) {
        console.log("[BLOCKCHAIN] contractAddress.json not found — Ethereum anchoring disabled");
        return;
      }

      const { address } = JSON.parse(fs.readFileSync(addressPath, "utf8"));
      this.provider = new ethers.JsonRpcProvider("http://127.0.0.1:8545");
      
      const privateKey = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
      this.wallet = new ethers.Wallet(privateKey, this.provider);
      this.contract = new ethers.Contract(address, CONTRACT_ABI, this.wallet);
      this.enabled = true;
      
      console.log("[BLOCKCHAIN] ✅ Connected to contract at", address);
    } catch (err) {
      console.log("[BLOCKCHAIN] ⚠️ Not connected:", err.message);
    }
  }

  async registerInvoice(invoiceId, invoiceHash, amount, dueDate) {
    if (!this.enabled) return null;
    try {
      const dueTimestamp = Math.floor(new Date(dueDate).getTime() / 1000);
      const tx = await this.contract.registerInvoice(
        invoiceHash,
        ethers.parseUnits(amount.toString(), "wei"),
        dueTimestamp
      );
      const receipt = await tx.wait();
      console.log(`[BLOCKCHAIN] Invoice ${invoiceId} anchored. Tx: ${receipt.hash}`);
      return receipt.hash;
    } catch (err) {
      console.error("[BLOCKCHAIN] registerInvoice failed:", err.message);
      return null;
    }
  }

  async distributePayout(invoiceId) {
    if (!this.enabled) return null;
    try {
      const tx = await this.contract.distributePayout(invoiceId);
      const receipt = await tx.wait();
      console.log(`[BLOCKCHAIN] Invoice ${invoiceId} payout on-chain. Tx: ${receipt.hash}`);
      return receipt.hash;
    } catch (err) {
      console.error("[BLOCKCHAIN] distributePayout failed:", err.message);
      return null;
    }
  }

  async distributePayoutWithLoss(invoiceId, recoveryPercentage) {
    if (!this.enabled) return null;
    try {
      const rpBasis = Math.floor(recoveryPercentage * 100);
      const tx = await this.contract.distributePayoutWithLoss(invoiceId, rpBasis);
      const receipt = await tx.wait();
      console.log(`[BLOCKCHAIN] Invoice ${invoiceId} loss payout on-chain. Tx: ${receipt.hash}`);
      return receipt.hash;
    } catch (err) {
      console.error("[BLOCKCHAIN] distributePayoutWithLoss failed:", err.message);
      return null;
    }
  }
}

module.exports = new BlockchainService();