// blockchain/scripts/deploy.js
// Robust deploy script that works with Hardhat + ethers v6 (hardhat-toolbox)

const { ethers } = require("hardhat");

async function main() {
  // Get signer (deployer)
  const [deployer] = await ethers.getSigners();

  // Get deployer address (v6 style)
  const deployerAddress = await deployer.getAddress();
  console.log("Deploying with account:", deployerAddress);

  // Get balance via provider (v6)
  try {
    const bal = await ethers.provider.getBalance(deployerAddress);
    console.log("Deployer balance:", ethers.formatEther(bal), "ETH");
  } catch (err) {
    console.warn("Unable to read deployer balance:", err.message);
  }

  // Get contract factory and deploy
  const AccessLog = await ethers.getContractFactory("AccessLog");
  console.log("Deploying AccessLog contract...");
  const accessLog = await AccessLog.deploy(); // start deployment tx

  // Wait for the deployment to complete (v6 API)
  await accessLog.waitForDeployment();

  // Get deployed address in a robust way
  let deployedAddress = null;
  if (accessLog.target) deployedAddress = accessLog.target;
  else if (accessLog.address) deployedAddress = accessLog.address;
  else if (typeof accessLog.getAddress === "function") deployedAddress = await accessLog.getAddress();

  console.log("AccessLog deployed to:", deployedAddress || "<unknown-address>");

  // Try calling owner() if present (Ownable) safely
  try {
    if (typeof accessLog.owner === "function") {
      const owner = await accessLog.owner();
      console.log("Contract owner():", owner);
    } else {
      console.log("owner() not available on AccessLog (OK if not implemented).");
    }
  } catch (err) {
    console.log("owner() call failed or not implemented (OK).");
  }

  console.log("Deployment complete.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Deploy script error:", err);
    process.exit(1);
  });
