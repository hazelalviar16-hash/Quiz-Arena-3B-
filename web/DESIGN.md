# Quiz Arena web design

## Account entry

Center a compact split panel over a warm spotlight and faded checkerboard floor. Place the pixel wordmark and account form on the left and the burgundy arcade illustration on the right. Cap the desktop card at 1120 pixels wide and keep the frame, artwork, and account switcher in place when moving between Log in and Sign up. The active option and the primary submit button use gold. Keep Continue as guest and its helper text below the login form, with local player and administrator setup links shown when available. On phones, show the form in a single column and hide the decorative artwork.

## Dashboard

Use the shared sidebar and account menu. Place the pixel cabinet and characters at the left of the orange and gold sunburst banner, with the pixel wordmark and greeting centered beside them. Give each live stat its own striped gold, blue, or mint frame. Use red and blue diagonal artwork panels for Multiplayer and Solo Mode with one play action per card. Frame achievements, the seven-day streak, and recent scores as a second row of cards. Stack layout groups on phones.

## Multiplayer

Place Join and Host Game side by side on desktop and stack them on phones. Use the standalone, high-resolution mint flag and gold arcade scenes. Keep the illustration divider, action title, and arrow aligned across both cards. Each card is a single interactive target.

## Joining a game

Use one compact panel with six digit boxes backed by a single room-code input. Keep the sidebar and account controls out of the entry view. QR scanning and player name editing open dialogs, and any join error appears beside the code field. The panel uses the Quiz Arena wordmark, gold trim, and yellow primary action in both themes.

## How to play

Keep the guide under Support in the sidebar. Arrange the joining, hosting, Solo Study, and scoring instructions on one continuous page. Use numbered steps and thin section dividers on the page background. Place the jump links beside the guide on desktop and above the article on narrow screens.

## Hosting a quiz

Host Game opens with the same card layout as Multiplayer. Casual uses the mint controller artwork and Official uses the gold clipboard artwork. The selection carries through quiz preparation and can be revised in Game Setup. Hosting directly from the Library opens the same picker for the selected quiz.

In Prepare quiz, show the selected quiz type beside the page title. Use the shared illustrated cards for Create manually and AI-assisted, with a compact shared panel below for Saved quizzes and Question bank.

On the Saved Quizzes screen, use one full-width list container and place title search above it. Show the question count directly under each quiz title. Keep Host quiz visible as the primary action. Put the quieter Delete button beside it on removable rows and ask for confirmation.

In AI-Assisted, offer PDF and topic as the two sources and keep manual editing available. The PDF flow uses a dialog with a local file picker, a grid of selectable page previews, and a selection summary. The page picker keeps its actions in the footer while previews scroll. The topic form places the topic and question options above the optional notes. On phones, keep the page's Back button and prioritize the controls.

Use the same four unnumbered progress bars for Quiz type, Prepare quiz, Game setup, and Lobby. Expose the phase labels to screen readers. Game Setup places the illustrated quiz summary beside the scoring rules, the shared time limit per question, and the Casual switches. The total time reflects the shared limit multiplied by the question count. Keep the optional moderator preview in a dialog. Create game lobby opens the lobby screen and starts room preparation immediately. Show the room code and QR when ready, or a retry action if preparation fails.

### Host results

Use the host header for the quiz title, player count, and node status. Place the leaderboard and submission count in the main column with score and practice sharing beside it. Keep the player-side rank, avatar, name, and score rows. Stack the panels on narrow screens. Use one table for per-question correct answers, missing submissions, and average response times. Open that table and the player answer grid through separate disclosures. Show grading for Official quizzes and challenge review when challenges exist.

## Quiz editor

The Multiplayer and Solo editors use a three-pane desktop workspace. The Quiz pane shows a miniature preview of each question with its type, media indicator, and answer slots. Highlight the selected question in gold and put its Duplicate and Remove actions beside the preview. The list scrolls independently with Add question below it. The center pane holds the active question, media, and answers. The right pane holds question type, points, and question actions. In Solo, question timers appear in the Quiz pane and are editable in the right pane. On narrower screens the properties follow the editor and can be reached from the Properties button. On phones the Quiz pane uses a question selector.

In the Multiplayer editor, Time for all questions appears above the selected question’s controls. The saved value fills the shared time limit in Game Setup. The header holds the quiz title, preview, local draft status, and the action to finish editing. The title opens the cover controls and, in Solo, subject and folder fields.

Question type opens a two-column picker with each arcade sprite centered above its label. Mark the current type with a gold tint and a checkmark. Keep the picker in the property panel’s flow on narrow screens so quiz authors can scroll through the choices.

| Role | Light | Dark |
| --- | --- | --- |
| Editor canvas | `#FBF6EA` | `#1C2136` |
| Question rail | `#F2E8D6` | `#252A41` |
| Primary action | `#FFC83D` | `#FFC83D` |
| Empty choice surface | `#FFFAF0` | `#FFFAF0` |

Use the existing pixel wordmark for the brand and a legible sans serif for editing. Show question media and numeric presets on demand. Use a two-column grid for choice questions when space allows, with the four tiles from the Quiz Arena app icon in answer order. Filled choices use their tile color mixed with ivory. A checkmark indicates correctness while the card keeps its tint, and the control exposes its purpose and checked state to assistive technology. Keep the photo button inside each supported answer card and reserve space for the correctness control while the answer is empty. Use ordered single-column fields for Identification and Sequencing. Keep focus indicators visible and place duplicate-answer errors next to the affected field.
