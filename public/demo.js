// /demo: one button that makes a fresh demo shop, then shows its name, number and PIN once.
import { startDemoShop } from './tailor/auth.js';

const $ = (id) => document.getElementById(id);

$('make').addEventListener('click', async () => {
  const button = $('make');
  button.disabled = true;
  $('error').hidden = true;
  try {
    const { shop, phone, pin } = await startDemoShop();
    $('shop-name').textContent = shop.name;
    $('phone').textContent = phone;
    $('pin').textContent = pin;
    $('start').hidden = true;
    $('done').hidden = false;
  } catch (err) {
    $('error').textContent = err.offline
      ? 'No connection. Check the signal and try again.'
      : err.message || 'Could not make a demo shop. Try again.';
    $('error').hidden = false;
    button.disabled = false;
  }
});
