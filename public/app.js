const auth = document.getElementById('auth');
const account = document.getElementById('account');
const form = document.getElementById('auth-form');
const message = document.getElementById('message');
const loginTab = document.getElementById('login-tab');
const signupTab = document.getElementById('signup-tab');
const submit = document.getElementById('submit');
let mode = 'login';

function setMode(next) {
  mode = next;
  const signup = mode === 'signup';
  document.getElementById('heading').textContent = signup ? 'Create your account.' : 'Welcome back.';
  document.getElementById('intro').textContent = signup ? 'Get started with a new account.' : 'Log in to your account to continue.';
  document.getElementById('password').autocomplete = signup ? 'new-password' : 'current-password';
  submit.textContent = signup ? 'Create account →' : 'Log in →';
  loginTab.classList.toggle('selected', !signup);
  signupTab.classList.toggle('selected', signup);
  loginTab.setAttribute('aria-pressed', String(!signup));
  signupTab.setAttribute('aria-pressed', String(signup));
  message.textContent = '';
}

function showAccount(email) {
  auth.hidden = true;
  account.hidden = false;
  document.getElementById('account-email').textContent = email;
}

async function post(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed.');
  return result;
}

loginTab.addEventListener('click', () => setMode('login'));
signupTab.addEventListener('click', () => setMode('signup'));
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  message.textContent = '';
  submit.disabled = true;
  const email = form.elements.email.value;
  try {
    const result = await post(`/${mode}`, { email, password: form.elements.password.value });
    form.elements.password.value = '';
    if (mode === 'signup') {
      setMode('login');
      message.textContent = result.message;
    } else {
      showAccount(email.trim().toLowerCase());
    }
  } catch (error) {
    message.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

document.getElementById('logout').addEventListener('click', async () => {
  try {
    await post('/logout', {});
    account.hidden = true;
    auth.hidden = false;
    setMode('login');
    message.textContent = 'Logged out.';
  } catch (error) {
    message.textContent = error.message;
  }
});

fetch('/api/me').then(async (response) => {
  if (response.status === 401) return;
  if (!response.ok) throw new Error('Could not check your session.');
  showAccount((await response.json()).email);
}).catch((error) => { message.textContent = error.message; });
