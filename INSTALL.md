# Quiz Arena — Study Card Alignment Fix
Install after QuizArena_Solo_Header_Alignment_Fix. Extract separately, stop Next.js, and use the main QuizArena-Clean folder (containing web and edge-server) as the target.

```bash
node install.cjs "YOUR_PROJECT_PATH" --check
node install.cjs "YOUR_PROJECT_PATH"
```
Restart from the web folder with `npm run dev`. Only web/app/solo-tools.css is replaced, with a backup. No changes to data or functionality. Card titles use a single line with existing title tooltips. At narrow widths the action buttons use a consistent second row. Browser rendering has not been tested.
