// RA-49: a trainee's zones (the user's own Zones screen, trainee's runs and zone starts).
import Screen from '../../../../run/[id]/zones'
import { TraineeRuns } from '../../../../../src/run/RunSource'

export default function TraineeZones() {
  return <TraineeRuns><Screen /></TraineeRuns>
}
