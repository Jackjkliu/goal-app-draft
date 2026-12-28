const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Keep the downloaded typefaces local when preparing a build for testers.
if (process.env.GOAL_SYSTEM_FONTS === '1') {
  config.resolver.blockList.push(/[\\/]assets[\\/]fonts[\\/].*\.otf$/);
}
module.exports = config;

