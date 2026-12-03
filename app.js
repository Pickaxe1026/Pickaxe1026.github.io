const categories = {};
const resources = [];

const search = document.querySelector('#search');
const filters = document.querySelector('#filters');
const list = document.querySelector('#resource-list');
const template = document.querySelector('#resource-template');
const title = document.querySelector('#results-title');
const count = document.querySelector('#result-count');
const empty = document.querySelector('#empty');
const emptyMessage = document.querySelector('#empty-message');
const reset = document.querySelector('#reset');
const storageKey = 'pickaxe-resource-favorites';
const filterLabels = { all: '全部资源', ...categories, favorites: '我的收藏' };
let activeFilter = 'all';
let favorites = new Set();

try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
  if (Array.isArray(saved)) favorites = new Set(saved);
} catch {
  // 收藏依然可以在当前页面使用。
}

const groups = new Map(Object.entries(categories).map(([category, label]) => {
  const section = document.createElement('section');
  const heading = document.createElement('h3');
  const entries = document.createElement('ul');
  heading.textContent = label;
  section.append(heading, entries);
  list.append(section);
  return [category, { section, heading, entries }];
}));

const items = resources.map((resource) => {
  const item = template.content.firstElementChild.cloneNode(true);
  const link = item.querySelector('a');
  const favorite = item.querySelector('.favorite');
  link.textContent = resource.name;
  link.href = resource.url;
  item.querySelector('.description').textContent = resource.description;
  const domain = new URL(resource.url).hostname.replace(/^www\./, '');

  const searchText = [
    resource.name, resource.description, resource.keywords, categories[resource.category], domain,
  ].join(' ').normalize('NFKC').toLowerCase();

  function updateFavorite() {
    const saved = favorites.has(resource.url);
    favorite.setAttribute('aria-pressed', String(saved));
    favorite.setAttribute('aria-label', `${saved ? '取消收藏' : '收藏'} ${resource.name}`);
    favorite.firstElementChild.textContent = saved ? '★' : '☆';
  }

  favorite.addEventListener('click', () => {
    if (favorites.has(resource.url)) {
      favorites.delete(resource.url);
    } else {
      favorites.add(resource.url);
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify([...favorites]));
    } catch {
      // 浏览器禁用存储时保留当前页面的收藏状态。
    }
    updateFavorite();
    updateResults();
    if (item.hidden) filterButtons.get('favorites').focus();
  });
  updateFavorite();
  groups.get(resource.category).entries.append(item);
  return { resource, item, searchText };
});

const filterButtons = new Map(Object.entries(filterLabels).map(([key, label]) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', () => {
    activeFilter = key;
    updateResults();
  });
  filters.append(button);
  return [key, button];
}));

function updateResults() {
  const query = search.value.normalize('NFKC').trim().toLowerCase();
  const terms = query ? query.split(/\s+/) : [];
  let visible = 0;

  for (const { resource, item, searchText } of items) {
    const categoryMatches = activeFilter === 'all' || activeFilter === resource.category;
    const filterMatches = activeFilter === 'favorites' ? favorites.has(resource.url) : categoryMatches;
    item.hidden = !filterMatches || !terms.every((term) => searchText.includes(term));
    if (!item.hidden) visible += 1;
  }

  for (const [category, { section, heading, entries }] of groups) {
    section.hidden = !entries.querySelector('li:not([hidden])');
    heading.hidden = activeFilter === category;
  }
  for (const [key, button] of filterButtons) {
    button.setAttribute('aria-pressed', String(key === activeFilter));
  }
  title.textContent = filterLabels[activeFilter];
  count.textContent = `${visible} 个资源`;
  empty.hidden = visible > 0;
  if (resources.length === 0) {
    count.hidden = true;
    filters.hidden = true;
    search.closest('.search').hidden = true;
    reset.hidden = true;
    emptyMessage.textContent = '资源列表暂未公开。';
    return;
  }
  if (visible === 0) {
    emptyMessage.textContent = activeFilter === 'favorites' && favorites.size === 0
      ? '点击资源旁的星标，即可收藏。'
      : '没有找到匹配的资源。';
  }
}

search.addEventListener('input', updateResults);
reset.addEventListener('click', () => {
  search.value = '';
  activeFilter = 'all';
  updateResults();
  search.focus();
});

document.addEventListener('keydown', (event) => {
  const editing = event.target instanceof Element
    && event.target.closest('input, textarea, select, [contenteditable]');
  if (event.key === '/' && !editing && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    search.focus();
  }
});

updateResults();
