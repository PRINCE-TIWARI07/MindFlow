# MoodFlow — Neon UI Redesign

Redesign the existing MoodFlow music streaming application with a premium futuristic neon aesthetic using neon red, electric blue, and neon yellow.

## 1. Design Direction

Create a polished, immersive music-streaming interface inspired by modern desktop music players, cyberpunk visuals, and high-end audio applications.

The interface should feel energetic, futuristic, responsive, and premium—not cluttered or excessively glowing.

### Color Palette

- Background: `#090A10`
- Primary surface: `#12131D`
- Secondary surface: `#1A1C29`
- Neon red: `#FF1744`
- Electric blue: `#00D9FF`
- Neon yellow: `#F9FF00`
- Primary text: `#F5F7FF`
- Secondary text: `#989BAD`
- Borders: `#292B3B`

### Color Usage

- **Neon red:** Primary play buttons, active playback indicators, selected navigation states.
- **Electric blue:** Search focus, secondary actions, waveform visualization, interactive highlights.
- **Neon yellow:** Mood indicators, selected filters, queue accents, and important status indicators.
- **Dark surfaces:** Main layout, sidebars, cards, and player panels.

Use red, blue, and yellow as controlled accents. Do not apply all three colors to every component.

## 2. Application Layout

Maintain the existing application functionality and improve its visual hierarchy.

### Left Sidebar

- MoodFlow logo with subtle neon styling.
- Home or Mood Radio.
- Trending music.
- Recently played.
- Mood navigation.
- User playlists.
- Active navigation item with a subtle neon-red background and indicator.
- Collapsible sidebar on smaller screens.

### Main Content Area

- Large, responsive search bar with electric-blue focus glow.
- Search results with album artwork, title, artist, duration, and playback availability.
- Recently played tracks and mood-based recommendations where already supported.
- Clear loading, empty-result, and provider-error states.
- Compact, readable song rows with smooth hover transitions.

### Right Queue Panel

- Display the upcoming queue.
- Highlight the currently playing song.
- Provide add, remove, and reorder controls where supported.
- Display the active context: Playlist, Radio, or Mood.
- Use neon-yellow accents for mood indicators.

### Bottom Music Player

- Fixed player bar across the bottom.
- Album artwork and track metadata on the left.
- Playback controls in the center.
- Progress bar with neon-red progress and a subtle blue glow.
- Volume control on the right.
- Clearly distinguish full-track playback from preview-only playback.
- Display actual duration and playback status from the audio source.

## 3. Component Styling

### Buttons

- Primary button: neon-red background with dark text or high-contrast white text.
- Secondary button: dark surface with electric-blue border.
- Tertiary actions: transparent background with subtle hover glow.
- Use consistent border radii and accessible focus states.

### Search Bar

- Rounded dark surface.
- Muted search icon.
- Electric-blue focus ring.
- Smooth transitions without distracting animation.
- Clear button and keyboard-accessible interactions.

### Song Rows

- Compact album artwork.
- Clear title and artist hierarchy.
- Hover background using a slightly brighter dark surface.
- Show playback actions on hover and focus.
- Highlight the active track with a red accent and restrained glow.

### Mood Chips

- Use small, rounded chips.
- Apply neon-yellow accents to selected moods.
- Use distinct labels and icons for each mood.
- Maintain readable text contrast.

### Album Artwork

- Preserve original artwork proportions.
- Use consistent thumbnail sizes.
- Add a subtle hover scale effect.
- Avoid artificial neon overlays that obscure the artwork.

## 4. Visual Effects

Use neon effects sparingly:

- Soft red glow for the active playback state.
- Blue glow for focused controls.
- Yellow highlights for selected moods.
- Smooth transitions between 150 and 250 milliseconds.
- Subtle progress-bar animation.
- Optional low-intensity background gradients.

Avoid excessive blur, large glowing shadows, flashing effects, and continuous animations.

Respect `prefers-reduced-motion`.

## 5. Typography

Use a clean modern sans-serif font such as Inter.

- Strong headings.
- Medium-weight song titles.
- Smaller muted artist labels.
- Tabular numerals for durations and timestamps.
- Consistent font sizes and spacing.

Prioritize readability over decorative typography.

## 6. Responsive Design

- Desktop: sidebar, main content, queue panel, fixed bottom player.
- Tablet: collapsible sidebar and narrower queue panel.
- Mobile: compact navigation, full-width content, accessible playback controls.
- Prevent the fixed player from covering content.
- Ensure all controls remain usable with touch and keyboard input.

## 7. Technical Requirements

- Inspect the existing React and TypeScript components before editing.
- Reuse the current routing, player state, search services, and queue logic.
- Use the existing styling framework where possible.
- Define shared design tokens using CSS variables or Tailwind configuration.
- Avoid introducing unnecessary dependencies.
- Preserve API integration and full-track playback behavior.
- Keep preview-only indicators and playback errors visible.
- Ensure accessible contrast and keyboard focus.
- Add loading skeletons and polished empty states.

## 8. Suggested Design Tokens

```css
:root {
  --bg: #090A10;
  --surface: #12131D;
  --surface-elevated: #1A1C29;
  --neon-red: #FF1744;
  --electric-blue: #00D9FF;
  --neon-yellow: #F9FF00;
  --text-primary: #F5F7FF;
  --text-secondary: #989BAD;
  --border: #292B3B;

  --glow-red: 0 0 18px rgba(255, 23, 68, 0.22);
  --glow-blue: 0 0 18px rgba(0, 217, 255, 0.18);
  --glow-yellow: 0 0 14px rgba(249, 255, 0, 0.14);

  --radius-card: 14px;
  --radius-control: 10px;
}
```

## 9. Acceptance Criteria

- The application consistently uses the red, blue, and yellow neon palette.
- The existing music player and playback logic remain functional.
- Search, mood selection, playlists, and queue controls continue to work.
- Active, hover, focus, loading, and error states are visually distinct.
- The interface remains readable and accessible.
- The layout works across desktop, tablet, and mobile.
- No major feature is removed or replaced with a static mockup.

## Final Instruction

Implement the redesign directly in the existing project. Inspect the current UI first, preserve working functionality, reuse existing components, and verify the application with a production build.

The final result should feel like a premium neon music platform: dark, immersive, clean, and vibrant, with red, blue, and yellow accents used intentionally.
