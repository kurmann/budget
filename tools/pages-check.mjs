// Pages builds independently of Actions. Run the same suite before publishing.
import {execFileSync} from 'node:child_process';
if (process.env.CF_PAGES === '1') {
  execFileSync(process.execPath, ['--test'], {stdio:'inherit'});
}
