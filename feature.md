# [feat] voice library: Search voices by name

## Goal and scope

**Before:** Finding a voice by name requires paging through the Voice Library.

![Voice Library before search, showing voice cards and pagination](feature-assets/voice-search/before.png)

**After:** Type `青年` to find voices such as `青年` and `世界最狂青年音`, even when they are on different pages.

## User flow

- Add a search field to the Voice Library. Match partial display names within the active tab: All Voices, My Voices, or Favorites.
- Keep the current query when switching tabs. Changing the query or tab returns to page one. Clearing the query restores browsing in the active tab.
- Show a clear message when no voices match. Matching cards retain the existing preview and selection actions.

## Implementation notes

Apply the name filter to the full eligible voice list before paginating. Reuse the existing voice catalog and tab filters. Localize the search label, clear action, and empty state in English and Chinese.

## Acceptance criteria

- [ ] A partial Chinese name finds matches across pages, and English names match regardless of case.
- [ ] Switching tabs narrows results to that tab. Pagination reflects only matching voices.
- [ ] Clearing a query restores the voice list, and a matching voice can still be previewed and selected.
- [ ] Search and empty states are usable in both English and Chinese.
