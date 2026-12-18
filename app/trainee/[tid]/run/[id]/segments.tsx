// RA-49: a trainee's steps (the user's own Segments screen, trainee's runs).
import Screen from '../../../../run/[id]/segments'
import { TraineeRuns } from '../../../../../src/run/RunSource'

export default function TraineeSegments() {
  return <TraineeRuns><Screen /></TraineeRuns>
}
