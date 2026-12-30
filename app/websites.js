// Keep the existing provider IDs for saved preferences.
const websites = {
  0: ["Google Fonts", "fonts.google.com"],
  1: ["Font Squirrel", "www.fontsquirrel.com"],
  2: ["Fontshare", "www.fontshare.com"],
  3: ["The League", "www.theleagueofmoveabletype.com"],
  4: ["DaFont", "www.dafont.com"],
  5: ["Fontsource", "fontsource.org"],
  15: ["FontSpace", "www.fontspace.com"],
  20: ["MyFonts", "www.myfonts.com"],
  21: ["Adobe Fonts", "fonts.adobe.com"],
};
const searchIds = Object.freeze([0, 5, 1, 2, 4, 15, 3, 21, 20]);
if (typeof module !== "undefined") {
  Object.defineProperty(websites, "searchIds", { value: searchIds });
  module.exports = websites;
}
