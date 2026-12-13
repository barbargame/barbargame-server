import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';

if (getApps().length === 0 && process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
  try {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    if (serviceAccount.private_key) {
      serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
    }
    initializeApp({
      credential: cert(serviceAccount),
    });
  } catch (err) {
    console.error('Inisialisasi Firebase gagal:', err.message);
  }
}

export async function sendPushNotification(fcmToken, title, body, data = {}) {
  if (!fcmToken || getApps().length === 0) return;
  try {
    await getMessaging().send({
      token: fcmToken,
      notification: { title, body },
      data: Object.fromEntries(
        Object.entries(data).map(([k, v]) => [k, String(v)])
      ),
      android: {
        priority: 'high',
      },
    });
  } catch (err) {
    console.error('Gagal kirim FCM:', err.message);
  }
}