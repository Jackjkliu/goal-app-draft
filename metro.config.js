const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Keep the downloaded typefaces local when preparing a build for testers.
if (process.env.GOAL_SYSTEM_FONTS === '1') {
  config.resolver.blockList.push(/[\\/]assets[\\/]fonts[\\/].*\.otf$/);
}
// The word filter's browser entry breaks in Metro. Use its React Native one everywhere.
config.resolver.resolveRequest = (context, name, platform) =>
  context.resolveRequest(
    name === 'obscenity'
      ? { ...context, unstable_conditionNames: [...context.unstable_conditionNames, 'react-native'] }
      : context,
    name,
    platform,
  );
module.exports = config;

