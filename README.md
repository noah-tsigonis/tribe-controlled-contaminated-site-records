# Tribe-Controlled Site Records (demo)

A proof of concept for Alaska tribal response programs. It pulls contaminated site records from the State of Alaska's public data, shows them on a map for one community, lets tribal staff add their own places and notes, and produces a draft public record of sites that an admin approves before anything is shared.

Live demo: https://tribal-site-records-demo-tt-3e52.vercel.app
Any username and any password will sign you in. Nothing is checked and there are no accounts.

## This is a demonstration

- No real tribal information is stored in the demo, and none should be entered.
- Every tribal entry shown is a made-up example and is labeled that way.
- No tribe is using this tool yet. It is not an official record of anything.
- Search engines and other crawlers are blocked on purpose.

## What works today

- Live Alaska DEC contaminated sites and groundwater plumes for any community in the state
- Open source map with Sentinel-2 satellite, USGS aerial, and street backgrounds
- Three roles to preview: admin, editor, viewer
- Tribal places and notes that stay private until an admin approves them
- A draft public record with print or PDF and a spreadsheet download
- Map image download that leaves out anything not approved
- A change log of every change to what the tribe keeps
- A DEMO watermark on every screen and printout

## What it is not yet

- The sign-in is open and the tribal entries are encrypted with a fixed demo key. That is fine for made-up examples and not acceptable for real information.
- The real tool is meant to run on a tribe's own server or office computer, so its files stay on tribal equipment. This hosted copy is only for showing the idea.
- If the state removes a site from its database, the real tool must keep the tribe's copy. The demo reads state data live and does not do that yet.

## How it was built

Built in December 2026 with AI coding assistance (Claude). Requirements, data sources, review, and the rules for how tribal information is handled are by Noah Tsigonis.

## Data and map credits

- State data and community locations: Alaska Department of Environmental Conservation, Contaminated Sites Program. Locations are approximate. Check the DEC site report before relying on any record.
- Map display: MapLibre GL
- Street map: OpenFreeMap, OpenMapTiles, data from OpenStreetMap contributors
- Imagery: USDA and USGS The National Map; Sentinel-2 cloudless 2016 by EOX IT Services GmbH (CC BY 4.0, contains modified Copernicus Sentinel data 2016 and 2017)

## Running your own copy

The app is plain HTML and JavaScript with a few small server functions, set up for Vercel.

1. Import this repository into a Vercel project.
2. Add an environment variable named `SESSION_SECRET` with a long random value.
3. Optional: connect a private Vercel Blob store so entries save on the server. Without it they save in the browser only.

## License

MIT. See [LICENSE](LICENSE). The license covers the code in this repository. It does not cover state data, map imagery, or any information a tribe enters into its own copy.
