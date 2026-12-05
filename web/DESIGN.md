# Quiz Arena web design

## Hosting a quiz

Host Game opens with a choice between Casual and Official using the existing arcade cards. The selection carries through quiz preparation and can be revised in Game Setup. Hosting directly from the Library opens the same picker for the selected quiz.

Use the same four unnumbered progress bars for Quiz type, Prepare quiz, Game setup, and Lobby. Expose the phase labels to screen readers. Game Setup shows the quiz summary, scoring and rule choices, and the lobby action in one compact view. Keep the optional moderator preview in a dialog so it stays available without expanding the setup page.

## Quiz editor

The Multiplayer and Solo editors use a three-pane desktop workspace. The Quiz pane lists question thumbnails and completion status. The center pane holds the active question, media, and answers. The right pane holds question type, time, points, and question actions. On narrower screens the properties follow the editor and can be reached from the Properties button. On phones the Quiz pane uses a question selector.

The header holds the quiz title, preview, local draft status, and the action to finish editing. The title opens the cover controls and, in Solo, subject and folder fields.

| Role | Light | Dark |
| --- | --- | --- |
| Editor canvas | `#FBF6EA` | `#1C2136` |
| Question rail | `#F2E8D6` | `#252A41` |
| Primary action | `#FFC83D` | `#FFC83D` |
| Empty choice surface | `#FFFAF0` | `#FFFAF0` |

Use the existing pixel wordmark for the brand and a legible sans serif for editing. Show question media and numeric presets on demand. Use a two-column grid for choice questions when space allows, with the four tiles from the Quiz Arena app icon in answer order. Filled choices use their tile color mixed with ivory. A checkmark indicates correctness while the card keeps its tint, and the control exposes its purpose and checked state to assistive technology. Keep the photo button inside each supported answer card and reserve space for the correctness control while the answer is empty. Use ordered single-column fields for Identification and Sequencing. Keep focus indicators visible and place duplicate-answer errors next to the affected field.
