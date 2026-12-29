// GOAL_BASE is the folder the online version is served from, such as /goal-app-draft.
module.exports = ({ config }) =>
  process.env.GOAL_BASE
    ? { ...config, experiments: { ...config.experiments, baseUrl: process.env.GOAL_BASE } }
    : config;
