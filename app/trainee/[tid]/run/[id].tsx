// RA-49: a trainee's run, read-only: the user's own run screen reading the trainee's runs.
import Screen from '../../../run/[id]'
import { TraineeRuns } from '../../../../src/run/RunSource'

export default function TraineeRun() {
  return <TraineeRuns><Screen /></TraineeRuns>
}
