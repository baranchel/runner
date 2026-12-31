# Profile Picture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A user adds, changes or removes a profile photo, and it shows in every initials circle.

**Architecture:** `profiles.photo` holds a path in the public bucket `avatars`. The phone uploads first, sets the column on the server, then saves locally (like `claimUsername`). `private.person()` returns it, so every list of people gets it; two shared components draw it.

**Tech Stack:** Supabase (Postgres, Storage), expo-image-picker, expo-image-manipulator, expo-image, expo-file-system, expo-sqlite, zustand.

**Spec:** `docs/superpowers/specs/2026-12-31-profile-picture-design.md`

## Global Constraints

- Branch `feature/avatars`. Read `.git/HEAD` before editing.
- Screens and stores never import `@supabase/supabase-js`; all calls live in `src/api/`.
- No raw hex in screens; styles from `src/utils/tokens.ts`; real iOS controls (`ActionSheetIOS`).
- Commit messages have no `Co-Authored-By` or other AI line. Show Bar the files and messages and wait for his OK before committing. Push only when Bar says.
- Run the migration only after Bar's OK, and before any `eas update`.
- The new packages exist only in build 1.7.0. No new package, no new build.

## Review Gates

After Task 4 and after Task 6: `npx tsc --noEmit`, all `*.check.ts`, iOS bundle.

---

### Task 1: Database

**Files:**
- Create: `supabase/migrations/2026-12-31-profile-photo.sql`
- Modify: `supabase/schema.sql` (`create table public.profiles`, `private.person`, after the `brand-logos` bucket)
- Test: `supabase/tests/friends.sql`

**Interfaces:**
- Produces: column `profiles.photo text`; bucket `avatars`; every person object from the server has `photo: string | null`.

- [ ] **Step 1: Add the failing test.** In `supabase/tests/friends.sql`, right before `set local role authenticated;`:

```sql
  update public.profiles set photo = ann || '/' || gen_random_uuid() || '.jpg' where user_id = ann;
  begin
    update public.profiles set photo = ann || '/x.jpg' where user_id = bob;
    raise exception 'photo from another folder accepted';
  exception when check_violation then null; end;
  begin
    update public.profiles set photo = 'https://example.com/x.jpg' where user_id = bob;
    raise exception 'web address accepted as photo';
  exception when check_violation then null; end;
```

and after the line `assert j ->> 'name' = 'Ann A' and j ->> 'relation' = 'none', 'search: short name, any case';`:

```sql
  assert j ->> 'photo' like ann || '/%.jpg', 'search: a stranger sees the photo';
```

- [ ] **Step 2: Write the migration** `supabase/migrations/2026-12-31-profile-photo.sql`:

```sql
-- RA-71: profile photo. Run once in the SQL Editor, BEFORE the eas update.
alter table public.profiles add column photo text
  constraint profiles_photo_own check (photo ~ ('^' || user_id::text || '/[a-z0-9-]+\.jpg$'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatars', 'avatars', true, 1048576, array['image/jpeg'])
  on conflict (id) do nothing;
-- Reading by address needs no rule (public bucket). Adding, listing and deleting: own folder only.
create policy "avatars own add" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars own list" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create or replace function private.person(who uuid, short boolean default false) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.user_id, 'username', p.username, 'photo', p.photo,
    'name', concat_ws(' ', p.first_name, case when short then left(p.last_name, 1) else p.last_name end))
  from public.profiles p where p.user_id = who
$$;
```

- [ ] **Step 3: Same changes in `supabase/schema.sql`.** In `create table public.profiles`, after the `notify` line:

```sql
  photo         text constraint profiles_photo_own check (photo ~ ('^' || user_id::text || '/[a-z0-9-]+\.jpg$')),  -- RA-71: file in the avatars bucket; null = initials
```

After the `brand-logos` bucket statement, add a `-- ─── Profile photos (RA-71) ───` heading with the `insert into storage.buckets` and the three `create policy` statements from Step 2. Replace `private.person` with the body from Step 2, written as `create function`.

- [ ] **Step 4: Ask Bar, then run.** Apply the migration with the Supabase connector (`apply_migration`), then run all seven files in `supabase/tests/` with `execute_sql`. Expected: no error from any. Then `get_advisors` (security): nothing new about `avatars` or `profiles`.

- [ ] **Step 5: Commit** `feat: profile photo column and bucket` (the three SQL files).

---

### Task 2: The photo in the app's data

**Files:**
- Modify: `src/friends/friends.ts:32`, `src/utils/profile.ts` (`ProfileRow`), `src/db/schema.ts`, `src/db/queries.ts` (`COLS.profiles`)
- Test: `src/db/sync.check.ts`

**Interfaces:**
- Produces: `Person.photo?: string | null`, `ProfileRow.photo?: string | null`.

- [ ] **Step 1: Failing check.** In `src/db/sync.check.ts`, next to the `badges_seen` lines:

```ts
eq(src('./queries.ts').includes("'photo'"), true, 'photo is a synced profile column')
```

Run `node src/db/sync.check.ts`. Expected: FAIL on that line.

- [ ] **Step 2: Implement.**

`src/friends/friends.ts`:

```ts
export interface Person { id: string; username: string | null; name: string; photo?: string | null }
```

`src/utils/profile.ts`, in `ProfileRow` after `username`:

```ts
  photo?: string | null        // RA-71: file in the avatars bucket; set on the server first (src/api/photos.ts)
```

`src/db/schema.ts`, after the `notify` line:

```ts
// RA-71: profile photo. Pull the profile again: an older app version may have dropped it.
if (!hasColumn('profiles', 'photo')) db.execSync("ALTER TABLE profiles ADD COLUMN photo TEXT; DELETE FROM sync_state WHERE key = 'pulled:profiles';")
```

`src/db/queries.ts`, in `COLS.profiles`, add `'photo'` before `'updated_at'`.

- [ ] **Step 3:** `node src/db/sync.check.ts` passes; `npx tsc --noEmit` is clean.

- [ ] **Step 4: Commit** `feat: keep the profile photo on the phone` (the five files).

---

### Task 3: Upload, pick, delete

**Files:**
- Create: `src/api/photos.ts`, `src/components/pickPhoto.ts`
- Modify: `src/api/auth.ts` (`deleteAccount`)

**Interfaces:**
- Produces:
  - `photoUrl(path: string): string`
  - `savePhoto(userId: string, uri: string | null): Promise<{ path: string | null } | null>` (`uri` null = remove; result null = failed)
  - `deletePhotos(userId: string, keep?: string | null): Promise<boolean>`
  - `pickPhoto(from: 'camera' | 'library'): Promise<string | null>` (a 512 × 512 JPEG file address; null = cancelled or refused)

- [ ] **Step 1: `src/api/photos.ts`**

```ts
// RA-71: profile photos, bucket `avatars`, one folder per user. Server first, like claimUsername.
import { File } from 'expo-file-system'
import { randomUUID } from 'expo-crypto'
import { supabase } from './supabase'

const bucket = () => supabase.storage.from('avatars')

export const photoUrl = (path: string) => bucket().getPublicUrl(path).data.publicUrl

const within = <T>(p: PromiseLike<T>, ms = 20_000) =>
  Promise.race([p, new Promise<null>(r => setTimeout(() => r(null), ms))])

/** Deletes the user's files except `keep`. false = something may be left. */
export async function deletePhotos(userId: string, keep?: string | null): Promise<boolean> {
  try {
    const list = await within(bucket().list(userId))
    if (!list || list.error) return false
    const old = list.data.map(f => `${userId}/${f.name}`).filter(p => p !== keep)
    if (!old.length) return true
    const gone = await within(bucket().remove(old))
    return !!gone && !gone.error
  } catch {
    return false
  }
}

/** uri null = remove. Returns the saved path, or null when nothing changed on the server. */
export async function savePhoto(userId: string, uri: string | null): Promise<{ path: string | null } | null> {
  try {
    const path = uri ? `${userId.toLowerCase()}/${randomUUID().toLowerCase()}.jpg` : null
    if (uri && path) {
      const up = await within(bucket().upload(path, await new File(uri).arrayBuffer(), { contentType: 'image/jpeg' }))
      if (!up || up.error) return null
    }
    const res = await within(supabase.from('profiles').update({ photo: path }).eq('user_id', userId).select('user_id'))
    if (!res || res.error || res.data?.length !== 1) {
      // Refused: take the new file away again. On a timeout the server may still have saved it, so it stays.
      if (res && path) await within(bucket().remove([path]))
      return null
    }
    await deletePhotos(userId, path)  // the old one, and leftovers of an earlier failure
    return { path }
  } catch {
    return null
  }
}
```

- [ ] **Step 2: `src/components/pickPhoto.ts`**

```ts
// RA-71: the iPhone's own picker with its square crop, shrunk for upload. The packages need build 1.7.0.
import { Alert, Linking } from 'react-native'

export async function pickPhoto(from: 'camera' | 'library'): Promise<string | null> {
  const Picker = await import('expo-image-picker')
  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator')
  if (from === 'camera' && !(await Picker.requestCameraPermissionsAsync()).granted) {
    Alert.alert('Camera is off', 'Allow the camera for Soleprint in Settings to take a photo.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Open Settings', onPress: () => Linking.openSettings() },
    ])
    return null
  }
  const options = { mediaTypes: ['images' as const], allowsEditing: true, aspect: [1, 1] as [number, number], quality: 1 }
  const res = from === 'camera' ? await Picker.launchCameraAsync(options) : await Picker.launchImageLibraryAsync(options)
  if (res.canceled) return null
  const image = await ImageManipulator.manipulate(res.assets[0].uri).resize({ width: 512, height: 512 }).renderAsync()
  return (await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri
}
```

- [ ] **Step 3: Delete account removes the files first.** In `src/api/auth.ts` add `import { deletePhotos } from './photos'`, and in `deleteAccount()` replace the first line inside `try` with:

```ts
    const { data } = await supabase.auth.getSession()
    const id = data.session?.user.id
    if (id && !(await deletePhotos(id))) return "Couldn't delete your photo. Check your internet and try again."
    const { error } = await supabase.rpc('delete_account')
```

- [ ] **Step 4:** `npx tsc --noEmit` is clean.

- [ ] **Step 5: Commit** `feat: upload and delete profile photos` (the three files).

---

### Task 4: The circle everywhere

**Files:**
- Modify: `src/components/Person.tsx` and every caller of `PersonRow` / `PersonTop`: `app/(tabs)/more/index.tsx`, `app/calendar/friends.tsx`, `app/friend-run/[owner]/[id].tsx`, `app/friends/[id].tsx`, `app/friends/index.tsx`, `app/friends/maps.tsx`, `app/friends/waiting.tsx`, `app/person/[id].tsx`, `app/race/[id].tsx`, `app/trainee/[tid].tsx`, `src/components/FriendRunCard.tsx`, `src/components/FriendsList.tsx`, `src/components/TraineesList.tsx`

**Interfaces:**
- Consumes: `photoUrl()`, `Person.photo`.
- Produces: `PersonRow` and `PersonTop` take a **required** `photo: string | null | undefined` (so `tsc` lists every caller). `PersonTop` also takes `onCircle?: () => void`, `onName?: () => void`, `busy?: boolean`.

- [ ] **Step 1: `Person.tsx`.** Add imports:

```tsx
import { ActivityIndicator, Pressable } from 'react-native'   // add to the existing react-native import
import { Image } from 'expo-image'
import { photoUrl } from '../api/photos'
```

Add above `PersonRow`:

```tsx
/** Initials, with the photo on top: no photo, or one that can't load, leaves the initials. */
function Face({ name, photo, big }: { name: string; photo: string | null | undefined; big?: boolean }) {
  return (
    <View style={[s.avatar, big && s.big]}>
      <Text style={[s.initials, big && s.bigInitials]}>{initials(name)}</Text>
      {!!photo && <Image source={photoUrl(photo)} style={s.photo} cachePolicy="disk" />}
    </View>
  )
}
```

`PersonRow`:

```tsx
export function PersonRow({ name, photo, sub, style, children }: { name: string; photo: string | null | undefined; sub?: ReactNode; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  return (
    <View style={[s.row, style]}>
      <Face name={name} photo={photo} />
```

`PersonTop` signature and the circle and name:

```tsx
export function PersonTop({ name, photo, username, role, scrolled, onCircle, onName, busy }: {
  name: string; photo: string | null | undefined; username?: string; role?: string; scrolled: Scrolled
  onCircle?: () => void; onName?: () => void; busy?: boolean
}) {
```

```tsx
      <Animated.View style={[s.circle, circle]}>
        <Pressable onPress={onCircle} disabled={!onCircle || busy} accessible={!!onCircle} accessibilityRole="button" accessibilityLabel="Profile photo">
          <Face name={name} photo={photo} big />
          {busy && <ActivityIndicator style={StyleSheet.absoluteFill} color={palette.ink} />}
        </Pressable>
      </Animated.View>
      <Animated.Text style={[font.number, s.center, fade]} accessibilityRole="header" onPress={onName}
        onLayout={e => { nameEnd.value = e.nativeEvent.layout.y + e.nativeEvent.layout.height }}>{name || 'Your profile'}</Animated.Text>
```

Styles:

```tsx
  avatar:   { width: 40, height: 40, borderRadius: 20, backgroundColor: palette.runningTint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photo:    { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  big:      { width: BIG, height: BIG, borderRadius: BIG / 2 },
  circle:   { marginBottom: 6, transformOrigin: 'bottom' },
```

- [ ] **Step 2: Pass the photo in lists.** Run `npx tsc --noEmit`; for each error add the prop from the same object that gives the name:

| Caller | Prop |
|---|---|
| `calendar/friends.tsx`, `friends/waiting.tsx:82`, `FriendsList.tsx:48,76`, `TraineesList.tsx` | `photo={p.photo}` / `photo={t.photo}` |
| `friends/waiting.tsx:92`, `friends/maps.tsx:69`, `FriendsList.tsx:59` | `photo={l.person.photo}` |
| `friends/maps.tsx:57` | `photo={c.photo}` |
| `friends/index.tsx` | `photo={found.photo}` |
| `race/[id].tsx` | `photo={r.person.photo}` |
| `FriendRunCard.tsx` | `photo={item.person.photo}` |
| `friend-run/[owner]/[id].tsx` | `photo={run.person.photo}` |
| `(tabs)/more/index.tsx` | `photo={profile?.photo}` |

- [ ] **Step 3: Pass the photo between pages.** Every `router.push` that sends `name` to `/person/[id]`, `/trainee/[tid]` or `/friends/[id]` also sends the photo:

```tsx
// FriendsList.tsx open(), :45 · friends/maps.tsx:56 · friends/waiting.tsx:57 · friends/index.tsx:42 · TraineesList.tsx:54
photo: p.photo ?? ''          // with that place's variable: c.photo, t.photo
// FriendRunCard.tsx
photo: item.person.photo ?? ''
```

In `person/[id].tsx`, `trainee/[tid].tsx` and `friends/[id].tsx` read it (`const { id, name, username, photo } = useLocalSearchParams<{ …; photo: string }>()`), pass `photo={photo}` to `PersonTop` / `PersonRow`, and add `photo` to the params these pages push on (`sharing()` and the two pushes in `person/[id].tsx` and `trainee/[tid].tsx`). Check nothing is missed: `grep -rn "name: .*username" app src --include=*.tsx` shows `photo` on every line.

- [ ] **Step 4:** `npx tsc --noEmit`, all checks, `npx expo export --platform ios` pass.

- [ ] **Step 5: Commit** `feat: show profile photos in the initials circles` (`Person.tsx` and the callers except More).

---

### Task 5: Change the photo on More

**Files:**
- Modify: `app/(tabs)/more/index.tsx`

**Interfaces:**
- Consumes: `pickPhoto()`, `savePhoto()`, `useProfileStore.save()`, `useAuthStore`, `PersonTop`'s `onCircle` / `onName` / `busy`.

- [ ] **Step 1:** Add `ActionSheetIOS` to the `react-native` import, and:

```tsx
import { savePhoto } from '../../../src/api/photos'
import { pickPhoto } from '../../../src/components/pickPhoto'
import { useAuthStore } from '../../../src/store/useAuthStore'
```

Inside `More()`:

```tsx
  const userId = useAuthStore(s => s.session?.user.id)
  const [savingPhoto, setSavingPhoto] = useState(false)
  const failed = () => Alert.alert("Couldn't save the photo", 'Check your internet and try again.')

  const setPhoto = async (from: 'camera' | 'library' | null) => {
    if (!userId || savingPhoto) return
    setSavingPhoto(true)
    try {
      const uri = from ? await pickPhoto(from) : null
      if (from && !uri) return  // cancelled
      const saved = await savePhoto(userId, uri)
      if (!saved) return failed()
      useProfileStore.getState().save(userId, { photo: saved.path })
    } catch (e) {
      console.warn('[photo]', e)
      failed()
    } finally {
      setSavingPhoto(false)
    }
  }

  const photoMenu = () => {
    const options = ['Take photo', 'Choose from library', ...(profile?.photo ? ['Remove photo'] : []), 'Cancel']
    ActionSheetIOS.showActionSheetWithOptions(
      { options, cancelButtonIndex: options.length - 1, destructiveButtonIndex: profile?.photo ? 2 : undefined },
      i => { if (i === 0) setPhoto('camera'); else if (i === 1) setPhoto('library'); else if (i === 2 && profile?.photo) setPhoto(null) },
    )
  }
```

Replace the `TouchableOpacity` around `PersonTop` with:

```tsx
      <PersonTop name={name} photo={profile?.photo} username={profile?.username ?? undefined} scrolled={scrolled}
        onCircle={photoMenu} onName={openInfo} busy={savingPhoto} />
```

Update the file's first comment to "the user's photo or initials and name on top".

- [ ] **Step 2:** `npx tsc --noEmit`, all checks, iOS bundle pass.

- [ ] **Step 3: Commit** `feat: add and remove a profile photo on More`.

---

### Task 6: Docs, review, phone test

**Files:**
- Modify: `CLAUDE.md`, `architecture.md`, `FRONTEND_SPEC.md`, `docs/HANDOFF.md`

- [ ] **Step 1: Docs.**
  - `CLAUDE.md`, after the Friends bullet: `- **Profile photo (RA-71)** — bucket \`avatars\` (own folder only), path in \`profiles.photo\`; change it only through \`savePhoto()\` (\`src/api/photos.ts\`, server first), then the profile save. Circles are drawn by \`Face\` in \`Person.tsx\`; a person passed between pages carries \`photo\` next to \`name\`. Needs build 1.7.0. See \`architecture.md\` → Profile photo.`
  - `architecture.md`: a "Profile photo" section with the spec's Data and Saving parts.
  - `FRONTEND_SPEC.md`: at the initials circle, "the photo covers the initials"; on More, the circle's action sheet.
  - `docs/HANDOFF.md`: state, the migration, what was tested; RA-33: report and block, privacy policy mentions photos.
- [ ] **Step 2:** Run the `code-reviewer` agent on `git diff main...HEAD`; fix what it finds.
- [ ] **Step 3:** Draft the RA-71 text without ready-made avatars and show Bar before editing Jira.
- [ ] **Step 4: Commit** `docs: profile photo`.
- [ ] **Step 5: Ask Bar, then** `eas update --branch preview --environment preview --message "profile photo"` (only after build 1.7.0 is on the phones).
- [ ] **Step 6: Phone test (Bar), two accounts:** add from library; add with the camera; change; remove; refuse the camera; aeroplane mode; the other account sees it in search, the friends list, the feed, the person page, the trainee page and a race; delete a test account that has a photo and check its folder in Storage is empty.
