# Social feed acceptance checklist (iOS / Android)

Use an isolated backend with test-only member accounts. Do not use the live member roster or submit reports against real members. The production 1.0.3 store submissions are not touched by this feature branch.

## Offline checks

- `npm ci` and `npx tsc --noEmit`
- `node scripts/social-smoke.cjs` (mock-only social transport, date grouping, share eligibility, 6 action-menu labels, 62 unique stamps)
- `expo export --platform ios --max-workers 1 --no-minify --no-bytecode`
- `expo export --platform android --max-workers 1 --no-minify --no-bytecode`
- Offline bundling is not a device test.

## Device acceptance

1. Login as a test member. Confirm home, ads, feed, messages, profile tabs; open the floating plus menu. All six actions must navigate to their respective existing or new screens; Android back closes overlay. Confirm the post form and bottom controls are not obscured by the floating plus.
2. With three or more curated features, confirm centered horizontal cards, 310×151 where space allows, left/right neighbors, snap and feature detail. Empty lists should show an honest empty state.
3. Create a company activity blog with JPEG/PNG/HEIC photo; confirm actual JPEG conversion, draft save, member-only default, edit, publish, public-visibility confirmation, and deleting only a disposable test article.
4. Check a second test member's new/following/popular/search timelines, date-group headers in JST, time next to author, 62 emoji categories, selection/removal/count, comments, post and comment reporting, and activity blog profile.
5. Test user blocking and management on isolated records. Verify member-only images require credentialed access and no native share action is offered; public article sharing must open Apple's/Android's OS share sheet using only the existing article link.
6. Verify network failure, offline empty/error states, read retry, scrolling, keyboard, and screen-reader labels. Check large font and small device sizes.
7. Test no changes to the existing case posting, advertisements, messaging and member navigation. No payment links or payment operations are introduced by this feature.
