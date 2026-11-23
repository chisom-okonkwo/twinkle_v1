# Still Notes App design assets

Source: the user's exported **Still Notes App** Figma Make project, `hgt3JG1WAolinWGif9GDQR`, supplied November 9, 2026.

- `fonts/` contains its original DM Sans and Lora files and their SIL Open Font License notices. The app loads named weights with `expo-font` at runtime; no remote font server is used.
- `icons/` preserves the original icon component's SVG geometry and 1.5px strokes in 24×24 SVGs. PNG counterparts render the same geometry at 4× resolution for the existing React Native Image-based icon component. They preserve aspect ratio when displayed at the requested icon size.
- `bloom` preserves the prototype's eight rotated ellipses and central circle, rendered at 4× from its 48×48 source. Used in the brand, Home feature card and Serendipity deck.
- `room-to-grow` preserves the original 350×330 SVG illustration, rendered at 2×. It occupies the Home feature card's lower-right decorative slot at the same aspect ratio and subdued opacity.

The rendering tool was used only during development, outside the application; it is not an app dependency. Prototype sample-note photos are not used for real account notes. Photo cards continue to display authenticated private attachments.
