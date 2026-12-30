import { useEffect, useState } from 'react';
import axios from 'axios';

const API = import.meta.env.WAROCKET_API_URL || '';
const api = axios.create({ baseURL: API, withCredentials: true });

export default function ConnectWhatsApp() {
  const [config, setConfig] = useState(null);
  const [status, setStatus] = useState('Loading Meta configuration…');
  const [accounts, setAccounts] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api.get('/api/whatsapp/embedded-signup/config')
      .then(({ data }) => {
        if (!alive) return;
        setConfig(data.data);
        setStatus('Ready to connect');
        loadSdk(data.data);
      })
      .catch(error => setStatus(error.response?.data?.message || 'Unable to load Meta configuration'));
    refreshAccounts();
    return () => { alive = false; };
  }, []);

  function loadSdk(meta) {
    if (window.FB) {
      window.FB.init({ appId: meta.appId, autoLogAppEvents: true, xfbml: false, version: meta.graphVersion });
      return;
    }
    window.fbAsyncInit = () => window.FB.init({
      appId: meta.appId, autoLogAppEvents: true, xfbml: false, version: meta.graphVersion,
    });
    if (!document.getElementById('facebook-jssdk')) {
      const script = document.createElement('script');
      script.id = 'facebook-jssdk';
      script.src = 'https://connect.facebook.net/en_US/sdk.js';
      script.async = true;
      script.defer = true;
      document.body.appendChild(script);
    }
  }

  async function refreshAccounts() {
    try {
      const { data } = await api.get('/api/whatsapp/accounts');
      setAccounts(data.data || []);
    } catch { /* User may not be logged in yet. */ }
  }

  async function connectWhatsApp() {
    if (!config || !window.FB) {
      setStatus('Meta SDK is still loading. Please try again.');
      return;
    }
    setBusy(true);
    setStatus('Complete the WhatsApp setup in the Meta popup…');
    let sessionInfo = null;

    const onMessage = event => {
      if (!event.origin.endsWith('facebook.com')) return;
      let payload = event.data;
      if (typeof payload === 'string') {
        try { payload = JSON.parse(payload); } catch { return; }
      }
      if (payload?.type !== 'WA_EMBEDDED_SIGNUP') return;
      if (payload.event === 'FINISH' || payload.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING') {
        sessionInfo = payload.data || payload;
      } else if (payload.event === 'CANCEL') {
        setStatus(`Signup cancelled${payload.data?.current_step ? ` at ${payload.data.current_step}` : ''}.`);
        setBusy(false);
      }
    };
    window.addEventListener('message', onMessage);

    window.FB.login(async response => {
      try {
        const code = response?.authResponse?.code;
        if (!code) {
          setStatus('Meta did not return an authorization code. Check app configuration and try again.');
          return;
        }
        // Give the Embedded Signup session message a moment to arrive.
        await new Promise(resolve => setTimeout(resolve, 700));
        const data = sessionInfo || {};
        const wabaId = data.waba_id || data.wabaId;
        const phoneNumberId = data.phone_number_id || data.phoneNumberId;
        const businessId = data.business_id || data.businessId;
        if (!wabaId || !phoneNumberId) {
          setStatus('Meta login succeeded, but WABA/Phone Number IDs were not received. Check Embedded Signup session event configuration.');
          return;
        }
        await api.post('/api/whatsapp/embedded-signup/complete', { code, wabaId, phoneNumberId, businessId });
        setStatus('WhatsApp number connected successfully.');
        await refreshAccounts();
      } catch (error) {
        setStatus(error.response?.data?.message || 'Unable to complete WhatsApp connection.');
      } finally {
        window.removeEventListener('message', onMessage);
        setBusy(false);
      }
    }, {
      config_id: config.configId,
      response_type: 'code',
      override_default_response_type: true,
      extras: { setup: {} },
    });
  }

  async function sendTest(accountId) {
    const to = window.prompt('Recipient number with country code, digits only (example 919876543210):');
    if (!to) return;
    const message = window.prompt('Message to send:');
    if (!message) return;
    try {
      const { data } = await api.post('/api/whatsapp/send', { accountId, to, message });
      window.alert(`Accepted by Meta. Message ID: ${data.data?.messages?.[0]?.id || 'received'}`);
    } catch (error) {
      window.alert(error.response?.data?.message || 'Message failed');
    }
  }

  return (
    <section style={{ maxWidth: 720, margin: '24px auto', padding: 20, fontFamily: 'Arial, sans-serif' }}>
      <h2>WhatsApp Numbers</h2>
      <p>{status}</p>
      <button type="button" onClick={connectWhatsApp} disabled={!config || busy}>
        {busy ? 'Connecting…' : 'Connect WhatsApp Number'}
      </button>
      <h3 style={{ marginTop: 28 }}>Connected senders</h3>
      {accounts.length === 0 ? <p>No WhatsApp numbers connected yet.</p> : accounts.map(account => (
        <div key={account.id} style={{ border: '1px solid #ddd', borderRadius: 8, padding: 14, marginTop: 10 }}>
          <strong>{account.verified_name || 'WhatsApp Business'}</strong>
          <div>{account.display_phone_number || account.phone_number_id}</div>
          <small>Status: {account.status} · Quality: {account.quality_rating || 'Not available'}</small>
          <div><button type="button" onClick={() => sendTest(account.id)}>Send custom text</button></div>
        </div>
      ))}
    </section>
  );
}
