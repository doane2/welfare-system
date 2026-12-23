import { POWERED_BY_NAME, POWERED_BY_URL } from '../lib/brand';

export default function PoweredBy() {
  return (
    <>
      Powered and Maintained by{' '}
      <a className="powered-link" href={POWERED_BY_URL} target="_blank" rel="noopener noreferrer">{POWERED_BY_NAME}</a>
    </>
  );
}
