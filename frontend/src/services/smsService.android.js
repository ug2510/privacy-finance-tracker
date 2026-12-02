import { PermissionsAndroid } from 'react-native';
import SmsAndroid from 'react-native-get-sms-android';
import { createTransaction } from '../api/financeApi';

function parseIndianBankSms(body) {
  const lower = body.toLowerCase();
  const isDebit = /\b(debited|spent|paid|sent|withdrawn)\b/.test(lower);
  const isCredit = /\b(credited|received|deposited)\b/.test(lower);
  if (!isDebit && !isCredit) return null;

  const amountMatch = body.match(/(?:rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (!amountMatch) return null;
  const amount = parseFloat(amountMatch[1].replace(/,/g, ''));
  if (isNaN(amount) || amount <= 0) return null;

  const merchantMatch = body.match(
    /(?:to|at|vpa|info[:\s])\s*([a-zA-Z0-9@._ -]{2,30})/i
  );
  const merchant = merchantMatch ? merchantMatch[1].trim() : 'Bank Alert';

  return {
    amount,
    type: isCredit ? 'CREDIT' : 'DEBIT',
    merchant,
    rawSms: body,
  };
}

export async function syncBankSms(limit = 30) {
  const granted = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.READ_SMS,
    {
      title: 'Read Bank SMS Alerts',
      message:
        'Privacy Finance reads bank transaction alerts locally to log expenses.',
      buttonPositive: 'Allow',
    }
  );

  if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
    throw new Error('SMS permission denied.');
  }

  return new Promise((resolve, reject) => {
    SmsAndroid.list(
      JSON.stringify({ box: 'inbox', maxCount: limit }),
      (fail) => reject(new Error(fail)),
      async (_count, smsList) => {
        try {
          const messages = JSON.parse(smsList);
          let syncedCount = 0;

          for (const msg of messages) {
            const parsed = parseIndianBankSms(msg.body || '');
            if (parsed) {
              await createTransaction(parsed);
              syncedCount++;
            }
          }
          resolve({
            syncedCount,
            message: `Synced ${syncedCount} bank alerts to your tracker.`,
          });
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}