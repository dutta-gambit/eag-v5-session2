#!/bin/bash
# Sets up a realistic "messy tabs" demo state for the Tab Debt Tracker video.
# Opens a bunch of tabs across several sites, including duplicates.
# Usage: ./demo-setup.sh

set -e

open_tab() { open -a "Google Chrome" "$1"; sleep 0.35; }

echo "Opening demo tabs in Chrome..."

# YouTube (many tabs)
open_tab "https://www.youtube.com"
open_tab "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
open_tab "https://www.youtube.com/results?search_query=chrome+extension+tutorial"
open_tab "https://www.youtube.com/feed/subscriptions"
open_tab "https://www.youtube.com/@Fireship"

# GitHub (several)
open_tab "https://github.com"
open_tab "https://github.com/trending"
open_tab "https://github.com/explore"

# Docs / reading
open_tab "https://developer.chrome.com/docs/extensions"
open_tab "https://developer.mozilla.org/en-US/docs/Web/API"
open_tab "https://news.ycombinator.com"

# Shopping / misc
open_tab "https://www.amazon.com"
open_tab "https://www.reddit.com"
open_tab "https://stackoverflow.com"

# Duplicates (same URL twice — these should be flagged)
open_tab "https://github.com"
open_tab "https://www.youtube.com"
open_tab "https://news.ycombinator.com"

echo ""
echo "Done. You should now have ~16 tabs with 3 duplicates."
echo "Open the Tab Debt Tracker popup to see the score."
