// Adds build values that come from environment variables to app.json.
//   METAKAI_BASE_URL  Path the web app is served from. Empty (the default) serves it at the site root,
//                     which is how Vercel hosts it. Set it, e.g. /app, to host it in a sub-folder.
module.exports = ({ config }) => {
  const baseUrl = (process.env.METAKAI_BASE_URL ?? '').replace(/\/+$/, '');
  return { ...config, experiments: { ...config.experiments, baseUrl } };
};
