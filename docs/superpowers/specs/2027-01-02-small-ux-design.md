# Small UI changes and share cards

Approved by Bar on 2027-01-02 from two clickable mockups. Branch `feature/small-ux`. JS and one SQL function, no new build (1.7.0).

## 1. Run screen
- **Kudos and comments** under the main numbers, one line without a background: thumb, two circles, "+3"; bubble, two circles, "+1". Kudos opens the list of people, comments the comments page. Nothing there = no line.
- **Splits:** two icons next to "Pace" (only for Splits): bars across or upright. Remembered. All in one card, never scrolling.
- **Bar:** Share and a ••• menu with words: Compare, Edit, Add / Change photo.
- "Synced from Apple Health" is the last line.

- The fade over the photo or map covers only the numbers and 44 pt above them.

## 2. Photos
- A person's big photo opens on the full screen (own photo: "View photo" in its menu). Small circles still open the person.
- Run and profile photos: pinch to zoom, pull down or tap to close.
- A run's row always shows the map, with a camera sign when there is a photo. The photo itself only without a map. The feed and the run screen keep the large photo.

## 3. Runs, Home, comments
- Hold a run (Runs, Home): the iPhone's menu with Change type (the run then has no blocks), Change shoe, Share, Compare.
- Own rows show the number of kudos and comments (`my_reactions()`).
- Home can be pulled down to load new runs.
- The line above the comments is a row that opens the run.

## 4. Share
- The video can be played in the page before it is made: play / pause by a tap (never by itself), a slider below. It is drawn from the same description the file is made from.
- New cards, each only when the run has it: **Splits** (two full km or more), **Achievement** (the best one it holds), **Workout** (two work steps or more), **Race** (the run is the result of a race in the calendar). Names scroll sideways. Never heart rate. No photo card: the sticker is for that.

## 5. A friend's run
One Details card, as on the own run screen, in place of the boxes.

## 6. Test on the phone
1. Run with and without kudos / comments; a tap on each side; a person from the kudos list.
2. Splits icons, a marathon upright, after a restart.
3. Hold a run on Runs and on Home: all four; select mode still ticks; scrolling doesn't open the menu.
4. Video: plays, pause, slider, swipe away and back; Save gives the same video; Cancel.
5. Each new card: Copy, Save, More.
6. Photo: zoom, pull down, tap; a person without a photo.
7. Home pull down; comments row (own, friend's, trainee's run) opens the run and doesn't stack pages.
8. Large text, VoiceOver, miles, aeroplane mode.
