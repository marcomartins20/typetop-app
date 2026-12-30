# Website lists and font catalogs

[← Back to typetop](README.md) · [Privacy Policy](PRIVACY.md)

Choose a **website list** to search sites you trust, or a **font catalog** to browse an index on your PC. Each uses a different JSON format. Both are optional.

## Find a family

Enter part of a family name in **Find online**. Matching families can include local fonts, imported catalog entries and names returned by supported websites. Select a name to check availability. A provider that only supports exact lookups may return fewer results.

[![External catalogs in typetop](screenshots/catalogs.png)](screenshots/catalogs.png)

## Import and search

- Choose **Font websites → Import websites** to load a JSON list from your PC. Review the domains and enable **Search imported websites** to send family names to the sites you select. Every import pauses this option until you turn it on again. You can remove individual websites or use **Export JSON** to save the list.
- **Add website** saves a local bookmark that opens in your browser. Bookmarks never receive searches.
- Use **External catalogs → Import catalog** to browse a local JSON file or import an index from a public HTTPS URL. Turn on **Include imported catalogs in Find online** to add local matches to your search results. The app searches the saved index on your PC without sending your query to its publisher.
- Both switches start off. Your choices, bookmarks and imported indexes stay on this PC. Fonts added to your library can be included in backups if you enable them.

## Website lists

A website list is optional. No extra list ships with the app. A name match is only a reference. It does not confirm availability or permission to download. Import trusted profiles only and keep credentials out of your files.

```json
{
  "format": "typetop-websites-v1",
  "websites": [
    {
      "name": "Example Studio",
      "url": "https://example.org/",
      "search": "/search?q={query}",
      "match": "links",
      "direct": false
    }
  ]
}
```

Replace the example domain and path with the HTTPS homepage and search route of a website that permits automated searches. You can use `{query}` or `{slug}` in a relative path. Supported match types are `links`, `heading`, `title`, `image` and `reference`. You can keep up to 40 websites. Set "direct" to true for a site that allows direct downloads. Find online can then offer matching public TTF, OTF or ZIP files. Review the license before downloading. Sites that require a login or browser challenge are unsupported.

## Font indexes

For a catalog of individual fonts, replace these example values with your own metadata and a public HTTPS file URL. Use **External catalogs** for this format.

```json
[
  { "name": "Example Sans", "style": "Regular", "url": "https://example.org/regular.ttf", "license": "OFL-1.1" }
]
```

**Check the license for each font.** Download options depend on the provider and the selected style. Some results link to the publisher. External sites and imported license labels are unverified. Confirm permissions with the publisher before using, backing up or sharing files.
