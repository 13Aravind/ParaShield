// blockchain/hardhat.config.js
require("@nomicfoundation/hardhat-toolbox");

/**
 * Configure the Solidity compiler versions here.
 * We add 0.8.18 to satisfy your contract pragma ^0.8.18.
 * If you have multiple contracts with different pragma, add them here.
 */
module.exports = {
  solidity: {
    compilers: [
      {
        version: "0.8.18",
        settings: {
          optimizer: { enabled: true, runs: 200 }
        }
      },
      // optional: keep 0.8.17 for other contracts if needed
      {
        version: "0.8.17",
        settings: {
          optimizer: { enabled: true, runs: 200 }
        }
      }
    ]
  },
  networks: {
    localhost: {
      url: "http://127.0.0.1:8545"
    }
  }
};
