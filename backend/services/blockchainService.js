const { ethers } = require("ethers");
const fs = require("fs");
const path = require("path");

const CONTRACT_ABI = [
  "function registerInvoice(bytes32 _invoiceHash, uint256 _amount, uint256 _dueDate) external returns (uint256)",
  "function distributePayout(uint256 _invoiceId) external",
  "function distributePayoutWithLoss(uint256 _invoiceId, uint256 _recoveryPercentage) external",
  "function invoiceCount() external view returns (uint256)"
];

class BlockchainService {
  constructor() {
    this.enabled = false;
    this.init();
  }
  init() {
    try {
      const addrPath = path.join(__dirname, "..", "contractAddress.json");
      if (!fs.existsSync(addrPath)) { console.log("[BLOCKCHAIN] contractAddress.json not found"); return; }
      const { address } = JSON.parse(fs.readFileSync(addrPath, "utf8"));
      this.provider = new ethers.JsonRpcProvider("http://127.0.0.1:8545");
      const pk = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
      this.wallet = new ethers.Wallet(pk, this.provider);
      this.contract = new ethers.Contract(address, CONTRACT_ABI, this.wallet);
      this.enabled = true;
      console.log("[BLOCKCHAIN] Connected to contract at", address);
    } catch (err) { console.log("[BLOCKCHAIN] Not connected:", err.message); }
  }
  async registerInvoice(id, hash, amount, dueDate) {
    if (!this.enabled) return null;
    try {
      const ts = Math.floor(new Date(dueDate).getTime() / 1000);
      const tx = await this.contract.registerInvoice(hash, ethers.parseUnits(amount.toString(), "wei"), ts);
      const rc = await tx.wait();
      console.log(`[BLOCKCHAIN] Invoice ${id} anchored. Tx: ${rc.hash}`);
      return rc.hash;
    } catch (err) { console.error("[BLOCKCHAIN] registerInvoice failed:", err.message); return null; }
  }
  async distributePayout(id) {
    if (!this.enabled) return null;
    try {
      const tx = await this.contract.distributePayout(id);
      const rc = await tx.wait();
      console.log(`[BLOCKCHAIN] Invoice ${id} payout. Tx: ${rc.hash}`);
      return rc.hash;
    } catch (err) { console.error("[BLOCKCHAIN] distributePayout failed:", err.message); return null; }
  }
  async distributePayoutWithLoss(id, rp) {
    if (!this.enabled) return null;
    try {
      const tx = await this.contract.distributePayoutWithLoss(id, Math.floor(rp * 100));
      const rc = await tx.wait();
      console.log(`[BLOCKCHAIN] Invoice ${id} loss payout. Tx: ${rc.hash}`);
      return rc.hash;
    } catch (err) { console.error("[BLOCKCHAIN] distributePayoutWithLoss failed:", err.message); return null; }
  }
}

module.exports = new BlockchainService();
