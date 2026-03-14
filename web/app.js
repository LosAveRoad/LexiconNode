const state = {
  token: null
};

const el = {
  accounts: document.getElementById('accounts'),
  loginForm: document.getElementById('loginForm'),
  username: document.getElementById('username'),
  password: document.getElementById('password'),
  loginStatus: document.getElementById('loginStatus'),
  walletRegisterForm: document.getElementById('walletRegisterForm'),
  walletAddress: document.getElementById('walletAddress'),
  walletDisplayName: document.getElementById('walletDisplayName'),
  walletLoginForm: document.getElementById('walletLoginForm'),
  walletLoginAddress: document.getElementById('walletLoginAddress'),
  walletStatus: document.getElementById('walletStatus'),
  loadProductsBtn: document.getElementById('loadProductsBtn'),
  productsOutput: document.getElementById('productsOutput'),
  decideForm: document.getElementById('decideForm'),
  query: document.getElementById('query'),
  budget: document.getElementById('budget'),
  decideOutput: document.getElementById('decideOutput'),
  buyForm: document.getElementById('buyForm'),
  buyQuery: document.getElementById('buyQuery'),
  buyBudget: document.getElementById('buyBudget'),
  buyOutput: document.getElementById('buyOutput'),
  demoBtn: document.getElementById('demoBtn'),
  demoOutput: document.getElementById('demoOutput')
};

const format = (data) => JSON.stringify(data, null, 2);

const authHeaders = () => {
  if (!state.token) {
    return {};
  }
  return { 'x-test-token': state.token };
};

const loadAccounts = async () => {
  const res = await fetch('/auth/test-accounts');
  const data = await res.json();
  el.accounts.textContent = `测试账号: ${data.map((u) => `${u.username}/${u.password}`).join(' | ')}`;
  if (data[0]) {
    el.username.value = data[0].username;
    el.password.value = data[0].password;
  }
};

el.loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const payload = {
    username: el.username.value.trim(),
    password: el.password.value.trim()
  };
  const res = await fetch('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) {
    el.loginStatus.textContent = `登录失败: ${format(data)}`;
    return;
  }
  state.token = data.token;
  el.loginStatus.textContent = `登录成功: ${data.user.displayName}`;
});

el.walletRegisterForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const payload = {
    walletAddress: el.walletAddress.value.trim(),
    displayName: el.walletDisplayName.value.trim()
  };
  const res = await fetch('/auth/register-wallet', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) {
    el.walletStatus.textContent = `钱包注册失败: ${format(data)}`;
    return;
  }
  state.token = data.token;
  el.walletStatus.textContent = `钱包注册成功并登录: ${data.user.displayName}`;
});

el.walletLoginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const payload = {
    walletAddress: el.walletLoginAddress.value.trim()
  };
  const res = await fetch('/auth/login-wallet', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) {
    el.walletStatus.textContent = `钱包登录失败: ${format(data)}`;
    return;
  }
  state.token = data.token;
  el.walletStatus.textContent = `钱包登录成功: ${data.user.displayName}`;
});

el.loadProductsBtn.addEventListener('click', async () => {
  const res = await fetch('/market/products', { headers: authHeaders() });
  const data = await res.json();
  el.productsOutput.textContent = format(data);
});

el.decideForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const payload = {
    query: el.query.value.trim(),
    budget: Number(el.budget.value)
  };
  const res = await fetch('/agent/decide', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  el.decideOutput.textContent = format(data);
});

el.buyForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const payload = {
    query: el.buyQuery.value.trim(),
    budget: Number(el.buyBudget.value)
  };
  const res = await fetch('/agent/decide-and-buy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  el.buyOutput.textContent = format(data);
});

el.demoBtn.addEventListener('click', async () => {
  const res = await fetch('/agent/demo-intelligence', {
    headers: authHeaders()
  });
  const data = await res.json();
  el.demoOutput.textContent = format(data);
});

loadAccounts();
