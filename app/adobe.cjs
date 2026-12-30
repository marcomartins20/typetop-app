module.exports = async (run, name) => {
  const file = require("path").join(__dirname, "font-check.exe");
  try {
    return (
      await run(file, name, { windowsHide: true, timeout: 45000 })
    ).stdout.trim();
  } catch {
    throw Error(
      "Font check timed out. Close any open Adobe dialogs and try again.",
    );
  }
};
