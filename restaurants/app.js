"use strict";

const byId = (id) => document.getElementById(id);
const cityCenter = [43.802, 87.607];
const defaultZoom = 12;
const storageKey = "urumqi-food-map.v1";
const sampleRestaurants = [
  { id: "sample-1", name: "二道桥烤包子", category: "烤包子", lat: 43.7806, lng: 87.6244, sample: true },
  { id: "sample-2", name: "红山手抓饭", category: "抓饭", lat: 43.8093, lng: 87.5996, sample: true },
  { id: "sample-3", name: "南湖拌面馆", category: "拌面", lat: 43.8293, lng: 87.6168, sample: true },
  { id: "sample-4", name: "友好路烤肉", category: "烤肉", lat: 43.8213, lng: 87.5849, sample: true },
  { id: "sample-5", name: "人民公园椒麻鸡", category: "椒麻鸡", lat: 43.7978, lng: 87.5957, sample: true },
];

const editor = byId("editor");
const form = byId("restaurant-form");
const nameField = byId("restaurant-name");
const categoryField = byId("restaurant-category");
const noteField = byId("restaurant-note");
const latField = byId("latitude");
const lngField = byId("longitude");
const removeDialog = byId("remove-dialog");
const drawButton = byId("draw");
const list = byId("list");
const pickBanner = byId("pick-banner");
const resetMapButton = byId("reset-map");
let noticeTimer;
let restaurants = readRestaurants();
let editingId = null;
let pendingRemoval = null;
let selectedId = null;
let drawnId = null;
let picking = false;
let editorOpened = false;
let draftMarker;
let returnFocus;

const map = L.map("map", { zoomControl: false }).setView(cityCenter, defaultZoom);
L.control.zoom({
  position: "topleft",
  zoomInTitle: "放大地图",
  zoomOutTitle: "缩小地图",
}).addTo(map);
L.control.scale({ imperial: false }).addTo(map);
const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);
const mapError = byId("map-error");
tiles.on("load", () => {
  mapError.hidden = Boolean(tiles.getContainer().querySelector(".leaflet-tile-loaded"));
});
tiles.on("tileload", () => { mapError.hidden = true; });
tiles.on("tileerror", () => {
  if (!tiles.getContainer().querySelector(".leaflet-tile-loaded")) mapError.hidden = false;
});

const markers = new Map();
const markerLayer = L.layerGroup().addTo(map);
const restaurantPopup = L.popup({ offset: [0, -28] });
const defaultIcon = pinIcon("");
const selectedIcon = pinIcon("selected-pin");
const draftIcon = pinIcon("draft-pin", "+");

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function showNotice(message) {
  const notice = byId("notice");
  notice.textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.textContent = ""; }, 4500);
}

function validCoordinates(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 85 && Math.abs(lng) <= 180;
}

function readRestaurants() {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored === null) return sampleRestaurants;
    const parsed = JSON.parse(stored);
    if (Array.isArray(parsed)) {
      return parsed.filter((place) => place && typeof place.id === "string"
        && typeof place.name === "string" && validCoordinates(place.lat, place.lng));
    }
  } catch {
    showNotice("读取餐馆清单失败，已显示预览示例。");
  }
  return sampleRestaurants;
}

function saveRestaurants(next) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    showNotice("当前浏览器无法保存餐馆，请检查存储权限后重试。");
    return false;
  }
  restaurants = next;
  return true;
}

function pinIcon(className, symbol = "饭") {
  return L.divIcon({
    className: "restaurant-pin " + className,
    html: '<span class="map-pin" aria-hidden="true"><span>' + symbol + '</span></span>',
    iconSize: [34, 34],
    iconAnchor: [17, 34],
    popupAnchor: [0, -34],
  });
}

function placeDetails(place) {
  return [place.category, place.sample ? "示例餐馆" : ""].filter(Boolean).join(" · ");
}

function popupFor(place) {
  const content = element("div");
  content.append(element("strong", place.name));
  const details = placeDetails(place);
  if (details) content.append(element("p", details));
  if (place.note) content.append(element("p", place.note));
  return content;
}

function rowAction(symbol, label, action) {
  const button = element("button", symbol, "small-button row-action");
  button.type = "button";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", action);
  return button;
}

function render() {
  map.closePopup(restaurantPopup);
  markerLayer.clearLayers();
  markers.clear();
  list.replaceChildren();
  for (const place of restaurants) {
    const marker = L.marker([place.lat, place.lng], {
      title: place.name,
      icon: defaultIcon,
      bubblingMouseEvents: false,
    }).addTo(markerLayer);
    marker.on("click", () => {
      if (picking) choosePoint(marker.getLatLng());
      else selectRestaurant(place);
    });
    markers.set(place.id, marker);

    const row = element("div", "", "restaurant-row");
    row.dataset.id = place.id;
    const select = element("button", "", "restaurant-select");
    select.type = "button";
    const icon = element("span", "饭", "row-icon");
    icon.setAttribute("aria-hidden", "true");
    const details = element("span", "", "row-details");
    details.append(element("strong", place.name));
    const description = placeDetails(place);
    if (description) details.append(element("span", description));
    select.append(icon, details);
    select.addEventListener("click", () => selectRestaurant(place, true));
    row.append(
      select,
      rowAction("✎", "编辑 " + place.name, (event) => startEditing(place, event.currentTarget)),
      rowAction("×", "移除 " + place.name, () => confirmRemoval(place)),
    );
    list.append(row);
  }
  byId("count").textContent = restaurants.length;
  drawButton.disabled = restaurants.length === 0;
  if (!restaurants.length) list.append(element("p", "清单是空的。添加餐馆后就可以抽取。", "empty"));
  updateSelection();
  renderDraw();
}

function updateSelection() {
  for (const [id, marker] of markers) {
    const active = id === selectedId;
    const icon = active ? selectedIcon : defaultIcon;
    if (marker.options.icon !== icon) marker.setIcon(icon);
    marker.setZIndexOffset(active ? 1000 : 0);
  }
  for (const row of list.children) row.classList.toggle("selected", row.dataset.id === selectedId);
}

function selectRestaurant(place, recenter = false) {
  selectedId = place.id;
  updateSelection();
  if (recenter) map.setView([place.lat, place.lng], Math.max(map.getZoom(), 14));
  restaurantPopup.setLatLng([place.lat, place.lng]).setContent(popupFor(place)).openOn(map);
}

function renderDraw() {
  const place = restaurants.find((restaurant) => restaurant.id === drawnId);
  const result = byId("draw-result");
  result.replaceChildren();
  drawButton.textContent = place ? "再抽一家" : "随机抽一家";
  if (!place) return;
  result.append(element("span", "抽到这家"), element("strong", place.name));
  const detail = placeDetails(place);
  if (detail) result.append(element("span", detail));
}

function setPicking(active) {
  picking = active;
  pickBanner.hidden = !active;
  byId("map").classList.toggle("picking", active);
  if (active) {
    map.closePopup();
    pickBanner.scrollIntoView({ block: "nearest" });
    byId("use-center").focus({ preventScroll: true });
  }
}

function setDraft(lat, lng) {
  latField.value = lat.toFixed(6);
  lngField.value = lng.toFixed(6);
  if (draftMarker) map.removeLayer(draftMarker);
  draftMarker = L.marker([lat, lng], { icon: draftIcon, interactive: false, keyboard: false }).addTo(map);
}

function choosePoint(point) {
  if (!picking) return;
  const lng = map.wrapLatLng(point).lng;
  if (!validCoordinates(point.lat, lng)) {
    showNotice("请选择有效的地图坐标。");
    return;
  }
  setDraft(point.lat, lng);
  setPicking(false);
  editorOpened = true;
  editor.showModal();
}

function startEditing(place, trigger) {
  if (picking) clearEdit(false);
  form.reset();
  returnFocus = trigger;
  editingId = place?.id ?? null;
  byId("editor-title").textContent = place ? "编辑餐馆" : "添加餐馆";
  if (!place) {
    setPicking(true);
    return;
  }
  nameField.value = place.name;
  categoryField.value = place.category ?? "";
  noteField.value = place.note ?? "";
  selectRestaurant(place, true);
  setDraft(place.lat, place.lng);
  editorOpened = true;
  editor.showModal();
}

function clearEdit(restoreFocus = true) {
  setPicking(false);
  editorOpened = false;
  if (draftMarker) map.removeLayer(draftMarker);
  draftMarker = undefined;
  form.reset();
  nameField.setCustomValidity("");
  editingId = null;
  if (restoreFocus) (returnFocus?.isConnected ? returnFocus : byId("add-top")).focus({ preventScroll: true });
  returnFocus = undefined;
}

function cancelPicking() {
  setPicking(false);
  if (editorOpened) editor.showModal();
  else clearEdit();
}

function confirmRemoval(place) {
  pendingRemoval = place;
  byId("remove-description").textContent = "将「" + place.name + "」从地图和抽取清单中移除。";
  removeDialog.showModal();
}

byId("add-top").addEventListener("click", (event) => startEditing(null, event.currentTarget));
byId("add-list").addEventListener("click", (event) => startEditing(null, event.currentTarget));
byId("use-center").addEventListener("click", () => choosePoint(map.getCenter()));
byId("cancel-pick").addEventListener("click", cancelPicking);
removeDialog.querySelector("form").addEventListener("submit", (event) => {
  if (event.submitter?.value !== "remove" || !pendingRemoval) return;
  event.preventDefault();
  const id = pendingRemoval.id;
  removeDialog.close();
  pendingRemoval = null;
  if (!saveRestaurants(restaurants.filter((place) => place.id !== id))) return;
  if (selectedId === id) selectedId = null;
  if (drawnId === id) drawnId = null;
  render();
  byId("add-list").focus({ preventScroll: true });
  showNotice("餐馆已移除。");
});
map.on("click", (event) => choosePoint(event.latlng));
document.addEventListener("keydown", (event) => {
  if (picking && event.key === "Escape") cancelPicking();
});
resetMapButton.addEventListener("click", () => {
  map.closePopup();
  map.setView(cityCenter, defaultZoom);
});
drawButton.addEventListener("click", () => {
  if (picking) clearEdit(false);
  const place = restaurants[Math.floor(Math.random() * restaurants.length)];
  if (!place) return;
  drawnId = place.id;
  renderDraw();
  selectRestaurant(place, true);
});
byId("close-editor").addEventListener("click", () => {
  editor.close();
  clearEdit();
});
byId("repick").addEventListener("click", () => {
  editor.close("repick");
  setPicking(true);
});
editor.addEventListener("cancel", (event) => {
  event.preventDefault();
  editor.close();
  clearEdit();
});
nameField.addEventListener("input", () => nameField.setCustomValidity(""));
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = nameField.value.trim();
  if (!name) {
    nameField.setCustomValidity("请输入餐馆名称。");
    nameField.reportValidity();
    return;
  }
  const lat = latField.valueAsNumber;
  const lng = lngField.valueAsNumber;
  if (!validCoordinates(lat, lng)) return;
  const existing = restaurants.find((place) => place.id === editingId);
  const id = existing?.id ?? crypto.randomUUID();
  const place = { id, name, lat, lng, category: categoryField.value.trim(), note: noteField.value.trim(), sample: existing?.sample ?? false };
  const next = existing ? restaurants.map((item) => item.id === id ? place : item) : [...restaurants, place];
  if (!saveRestaurants(next)) return;
  editor.close();
  render();
  clearEdit();
  selectRestaurant(place, true);
  showNotice(existing ? "餐馆已更新。" : "餐馆已添加。");
});

render();
