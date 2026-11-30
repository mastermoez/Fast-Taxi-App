const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

if (!config.resolver.assetExts.includes("pbf")) {
  config.resolver.assetExts.push("pbf");
}

module.exports = config;
