# BlockTube

A browser extension that removes unwanted YouTube content before it is shown. This glossary covers how channels are blocked by country and by curation.

## Language

### Channel country

**Declared country**:
The location a channel states on its own About page. It is never inferred from language, name or content.
_Avoid_: Origin, nationality, channel location

**Undeclared channel**:
A channel that has been checked and states no country.
_Avoid_: Unknown country, no country

**Unchecked channel**:
A channel whose declared country has not been looked up yet.
_Avoid_: Unknown country, undeclared

### Blocking

**Blocked country**:
A country the user has chosen to block, so that every channel declaring it is blocked.
_Avoid_: Country filter, country keyword

**Curated blocklist**:
A maintained list of unwanted channels that users of this fork can choose to apply, independent of any country.
_Avoid_: Remote blocklist, country list

**Manual filter**:
A rule the user wrote or created themselves, such as a title keyword or a specific channel. It always takes precedence over an allowed channel.
_Avoid_: Custom filter, user block

**Allowed channel**:
A channel the user has exempted from both blocked countries and the curated blocklist, but not from **manual filters**.
_Avoid_: Whitelisted channel, exception
