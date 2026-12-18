// RA-49: a trainee's splits (the user's own Splits screen, trainee's runs).
import Screen from '../../../../run/[id]/splits'
import { TraineeRuns } from '../../../../../src/run/RunSource'

export default function TraineeSplits() {
  return <TraineeRuns><Screen /></TraineeRuns>
}
