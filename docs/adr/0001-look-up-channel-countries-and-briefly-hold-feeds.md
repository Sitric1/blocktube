---
status: accepted
---

# Look up channel countries ourselves and briefly hold feeds for the answer

YouTube's feed data does not include a channel's declared country, so relying on About pages the user happens to open leaves most channels from a blocked country visible. When at least one country is blocked, BlockTube therefore looks up unchecked channels itself, and holds the feed or video for at most 1 second while it waits. After that the content is shown, and anything a late answer blocks is removed.

The lookup is a single signed-out request per channel to YouTube's undocumented `youtubei/v1/browse` endpoint, using a constructed About-panel continuation token and always asking for English so that country names map reliably to country codes.

## Considered Options

- **Learn countries only from About pages the user opens**: no extra traffic, but it mostly blocks channels the user has already visited.
- **Show immediately and remove later**: no delay, but blocked videos routinely flash up.
- **Hold until every lookup finishes**: nothing flashes, but one stalled lookup freezes YouTube.
- **Load the full channel page to obtain a token**: avoids constructing the token, but costs about 71 KB compressed per channel instead of about 10 KB.

## Consequences

- YouTube can change the request format without notice. Lookups must fail safely: channels stay unchecked and visible, and Options reports the failure.
- "Filtered before render" is no longer absolute. A slow lookup can let a blocked video appear briefly the first time its channel is seen.
- Holding the first page load means extending the existing startup queue, which still needs a prototype. If that fails, first page loads show immediately and remove late.
- Embedded players read responses synchronously and cannot wait, so they only block channels whose country is already known.
