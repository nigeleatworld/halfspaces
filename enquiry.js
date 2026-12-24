// Leave empty until the conversion action is verified in Ads and privacy/index.html describes it.
const adsDestination = '';

(() => {
  const form = get('enquiry'), replyTo = get('reply'), send = get('send');
  const error = get('send-error'), sent = get('sent'), measure = get('measure');
  const params = new URLSearchParams(location.search);
  const adVisit = ['gclid','gbraid','wbraid'].some(key => /^[a-zA-Z0-9_-]{1,512}$/.test(params.get(key) || ''));
  const offerMeasurement = adVisit && /^AW-\d+\/[A-Za-z0-9_-]+$/.test(adsDestination);
  let attempt, busy = false;

  function countEnquiry(id) {
    const tag = adsDestination.split('/')[0];
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    gtag('consent', 'default', {
      ad_storage:'granted', ad_user_data:'granted', ad_personalization:'denied', analytics_storage:'denied'
    });
    gtag('js', new Date());
    gtag('config', tag, {allow_enhanced_conversions:false, allow_ad_personalization_signals:false, send_page_view:false});
    gtag('event', 'conversion', {send_to:adsDestination, transaction_id:id});
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + tag;
    document.head.append(script);
  }

  function problem(text, field) {
    error.hidden = false;
    error.textContent = text;
    if (field) {
      field.setAttribute('aria-invalid','true');
      field.setAttribute('aria-describedby', field === draft ? 'draft-hint send-error' : 'send-error');
    }
    (field || error).focus();
  }

  function clearError() {
    error.hidden = true;
    error.textContent = '';
    draft.removeAttribute('aria-invalid');
    replyTo.removeAttribute('aria-invalid');
    draft.setAttribute('aria-describedby', 'draft-hint');
    replyTo.removeAttribute('aria-describedby');
  }

  function lock(active) {
    busy = active;
    form.setAttribute('aria-busy', String(active));
    send.setAttribute('aria-disabled', String(active));
    for (const field of [draft, replyTo, measure, get('copy')]) field.disabled = active;
    send.textContent = active ? 'Sending…' : 'Send to Nigel';
  }

  form.addEventListener('input', clearError);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !sent.hidden) return;
    clearError();
    notice.textContent = '';
    const message = draft.value.trim();
    const emailAddress = replyTo.value.trim();
    if (!message) return problem('Tell me a little about the job first.', draft);
    if (message.length > 650) return problem('Please shorten your message to 650 characters.', draft);
    if (!replyTo.checkValidity() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailAddress)) {
      return problem('Enter an email address where I can reach you.', replyTo);
    }
    if (!attempt || attempt.message !== message || attempt.email !== emailAddress) {
      attempt = {id:crypto.randomUUID(), email:emailAddress, message, website:get('leave-blank').value};
    }
    const {id} = attempt;
    const consent = offerMeasurement && measure.checked;
    lock(true);
    notice.textContent = 'Sending your message…';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let response, result;
    try {
      response = await fetch('/api/enquiry', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(attempt),
        signal:controller.signal, redirect:'error', referrerPolicy:'origin'
      });
      if (response.headers.get('Content-Type')?.includes('application/json')) result = await response.json();
    } catch {
      // A retry of exactly the same message reuses its receipt.
    } finally {
      clearTimeout(timeout);
      lock(false);
      notice.textContent = '';
    }
    if (response?.status === 429) return problem('Please wait a minute and try again, or email me below.');
    if (response?.status === 400) return problem('Check your email and message, or use the email link below.');
    if (result?.closed) return problem('The form can’t send messages right now. Please email me below. Your draft is still here.');
    if (!response?.ok || result?.accepted !== true || result.id !== id) {
      return problem(result?.uncertain ? 'I couldn’t confirm your message went through. Please email me below. Your draft is still here.' :
        'I couldn’t tell whether your message went through. Try again or use the email link below. Your draft is still here.');
    }
    form.hidden = true;
    form.reset();
    draft.value = replyTo.value = '';
    attempt = undefined;
    edited = false;
    buildEmail();
    get('reference').textContent = 'Reference ' + id.slice(0, 8);
    sent.hidden = false;
    sent.focus();
    if (consent) countEnquiry(id);
  });
  if (window.isSecureContext && window.crypto?.randomUUID && body.classList.contains('ready')) {
    form.noValidate = true;
    measure.checked = false;
    get('measure-option').hidden = !offerMeasurement;
    form.hidden = false;
  }
})();
