// Usage: npm run hash-password -- <password>  → prints the value for the password_hash column
import { hashPassword } from '../src/modules/access/password.js';

const password = process.argv[2];
if (!password) {
  console.error('usage: npm run hash-password -- <password>');
  process.exit(1);
}
console.log(hashPassword(password));
