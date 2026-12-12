# Pantry Run

Which store should I go to today? Go through your groceries one item at a time, note
quality and price at each store, and get a trip plan. All sample stores are made up.

It's a plain website with no build step, no server and no tracking. It works offline,
and you can add it to a phone's Home Screen.

For each store you can record an exact price, how the price seems (cheap, fair, expensive),
or the same marked **Just a guess**. Exact prices and things you've seen can steer the trip
plan; guesses only show up as "probably cheap" and in a list of things worth checking.

## Your data

The app and the data live apart:

- **This repository** holds only the app.
- **Your groceries** stay in your browser and, if you connect one, in a file called
  `pantry.json` in your own **private** GitHub repository. The app refuses to sync with a public one.

On the **Data** page, enter the repository and a fine-grained token that can access only
that repository (Contents: Read and write). The token stays on that device.

**Sync** pulls, merges and pushes. Every sync with changes is one commit. Changes to
different fields are all kept; if two devices changed the same field, the later edit wins.

On an iPhone, open the site in Safari, choose Share → Add to Home Screen, and connect from
the Home Screen app. It keeps its own storage, separate from Safari's.

## Development

```sh
python3 -m http.server 8000    # then open http://localhost:8000
```

Open `/tests/` on the same server to run the tests. Change `VERSION` in `sw.js` with every
release, or devices will keep using their saved copy.

| File | Purpose |
|---|---|
| `js/model.js` | the data format and every change to it |
| `js/state.js` | storage on the device and GitHub sync |
| `js/merge.js` | three-way merge |
| `js/planner.js` | trip plan |
| `js/notes.js` | reads scores from a note, with plain rules |
| `js/units.js` | unit conversion |
| `js/cheer.js` | the thank-you when you add information |
| `js/card.js`, `js/pages.js` | pages |
