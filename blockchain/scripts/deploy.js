const hre = require("hardhat");

async function main() {
  const InvoiceFintech = await hre.ethers.getContractFactory("InvoiceFintech");
  const contract = await InvoiceFintech.deploy();
  await contract.waitForDeployment();
  const address = await contract.getAddress();
  console.log("InvoiceFintech deployed to:", address);
  const fs = require("fs");
  fs.writeFileSync("../backend/contractAddress.json", JSON.stringify({ address, network: "localhost", timestamp: new Date().toISOString() }, null, 2));
  console.log("Address saved to backend/contractAddress.json");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
