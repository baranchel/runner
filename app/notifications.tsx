// RA-59: which messages the user wants. Every change saves at once. Rules and defaults: src/notify/notify.ts.
import DateTimePicker from '@react-native-community/datetimepicker'
import { Linking, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native'
import { Segmented } from '../src/components/Segmented'
import { Group, Row } from '../src/components/ui'
import { askApple, scheduleRecap } from '../src/notify/native'
import { dailyAt, isOn, traineeMode, withSwitch, type Notify, type Switch as Kind } from '../src/notify/notify'
import { planReminders } from '../src/notify/remind'
import { usePermission } from '../src/notify/usePermission'
import { useCoachStore } from '../src/store/useCoachStore'
import { useProfileStore } from '../src/store/useProfileStore'
import { buttons, font, palette, shape } from '../src/utils/tokens'

const MODES = [{ key: 'each', label: 'Per trainee' }, { key: 'daily', label: 'Daily review' }] as const
const two = (n: number) => String(n).padStart(2, '0')
const hhmm = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`
const atTime = (t: string) => { const [h, m] = t.split(':').map(Number), d = new Date(); d.setHours(h, m, 0, 0); return d }

export default function Notifications() {
  const profile = useProfileStore(s => s.profile)
  const coaches = useCoachStore(s => !!s.home?.trainees.length)
  const [permission, readPermission] = usePermission()
  const n = profile?.notify ?? {}, mode = traineeMode(n)
  const save = (next: Notify) => { if (profile) { useProfileStore.getState().save(profile.id, { notify: next }); scheduleRecap(); planReminders() } }
  const line = (kind: Kind, label: string) => <Toggle key={kind} label={label} on={isOn(n, kind)} onChange={on => save(withSwitch(n, kind, on))} />

  return (
    <ScrollView style={shape.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      {(permission === 'off' || permission === 'ask') && (
        <View style={s.card}>
          <Text style={font.bodyStrong}>Notifications are off</Text>
          <Text style={font.support}>{permission === 'off' ? 'Turn them on for Soleprint in the iPhone settings.' : 'Allow them to hear about the things below.'}</Text>
          <TouchableOpacity style={[buttons.primary, s.cta]} activeOpacity={0.82} accessibilityRole="button"
            onPress={() => (permission === 'off' ? Linking.openSettings() : askApple().then(readPermission))}>
            <Text style={buttons.primaryText}>{permission === 'off' ? 'Open settings' : 'Turn on'}</Text>
          </TouchableOpacity>
        </View>
      )}

      <Group title="My runs" note="One hour after a run loaded, if it has no type or effort yet.">
        {line('run', 'Reminder to classify and rate')}
      </Group>

      <Group title="Friends" note="For one friend's runs, use the switch on their page. It counts more than this one.">
        {line('request', 'Friend requests')}
        {line('accepted', 'Request accepted')}
        {line('kudos', 'Kudos')}
        {line('comments', 'Comments')}
        {line('friendRuns', "Friends' new runs")}
        {line('raceInvite', 'Race invitations')}
      </Group>

      <Group title="My coach">
        {line('coachRequest', 'Coach requests')}
        {line('coachTarget', 'New or changed target')}
      </Group>

      {coaches && (
        <Group title="My trainees" note={mode === 'daily'
          ? 'One message a day with everyone who ran. Someone you turn on on their own page also gets a message for each run.'
          : 'To leave someone out, use the switch on their page.'}>
          {line('coachAccepted', 'Request accepted')}
          <Toggle label="Trainees' runs" on={mode !== 'off'} onChange={on => save({ ...n, trainees: on ? 'each' : 'off' })} />
          {mode !== 'off' && (
            <View style={s.pick}><Segmented options={MODES} value={mode} onChange={trainees => save({ ...n, trainees })} /></View>
          )}
          {mode === 'daily' && (
            <Row label="Time" right={
              <DateTimePicker mode="time" display="compact" minuteInterval={15} themeVariant="light" accentColor={palette.running}
                value={atTime(dailyAt(n))} onChange={(_, d) => { if (d) save({ ...n, dailyAt: hhmm(d) }) }} />
            } />
          )}
        </Group>
      )}

      <Group title="Soleprint">
        {line('recap', 'Year recap')}
      </Group>
    </ScrollView>
  )
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <Row label={label} right={
      <Switch value={on} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: palette.running, false: palette.fill }} ios_backgroundColor={palette.fill} />
    } />
  )
}

const s = StyleSheet.create({
  content: { ...shape.content, paddingTop: 12, gap: 20 },
  card:    { ...shape.card, gap: 8 },
  cta:     { alignSelf: 'flex-start', marginTop: 4 },
  pick:    { paddingHorizontal: 16, paddingVertical: 10 },
})
