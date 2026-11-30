// Built-in dish list. RULE: codes are permanent. Never change or reuse a code,
// only add new dishes at the end with the next free number, or old menu links break.

export const GROUPS = [
  { key: 'drinks', name: 'Chai & drinks', hi: 'Garam ya thanda' },
  { key: 'snacks', name: 'Snacks', hi: 'Chatpata nashta' },
  { key: 'breakfast', name: 'Breakfast', hi: 'Subah ka nashta' },
  { key: 'mains', name: 'Thali & mains', hi: 'Pet bhar khana' },
  { key: 'roti', name: 'Roti & rice', hi: 'Garma garam' },
  { key: 'sweets', name: 'Sweets', hi: 'Kuch meetha' },
  { key: 'tiffin', name: 'Tiffin', hi: 'Ghar jaisa' },
  { key: 'special', name: 'Specials', hi: 'Hamari khaas' },
];

// [code, name, group index, veg 1 / non-veg 0, typical price shown as a hint]
const RAW = [
  [1, 'Masala Chai', 0, 1, 20], [2, 'Cutting Chai', 0, 1, 12], [3, 'Adrak Chai', 0, 1, 20],
  [4, 'Elaichi Chai', 0, 1, 20], [5, 'Filter Coffee', 0, 1, 30], [6, 'Cold Coffee', 0, 1, 70],
  [7, 'Sweet Lassi', 0, 1, 50], [8, 'Masala Chaas', 0, 1, 30], [9, 'Nimbu Pani', 0, 1, 30],
  [10, 'Badam Milk', 0, 1, 50], [11, 'Mango Lassi', 0, 1, 70], [12, 'Kesar Doodh', 0, 1, 50],

  [13, 'Samosa', 1, 1, 20], [14, 'Kachori', 1, 1, 25], [15, 'Pakora', 1, 1, 40],
  [16, 'Bread Pakora', 1, 1, 30], [17, 'Vada Pav', 1, 1, 25], [18, 'Pav Bhaji', 1, 1, 90],
  [19, 'Aloo Tikki', 1, 1, 40], [20, 'Maggi', 1, 1, 50], [21, 'Veg Sandwich', 1, 1, 60],
  [22, 'Paneer Tikka', 1, 1, 180], [23, 'Chicken Tikka', 1, 0, 220], [24, 'Egg Roll', 1, 0, 60],
  [25, 'Veg Momos', 1, 1, 70], [26, 'Chicken Momos', 1, 0, 90], [27, 'French Fries', 1, 1, 80],

  [28, 'Aloo Paratha', 2, 1, 60], [29, 'Gobi Paratha', 2, 1, 70], [30, 'Paneer Paratha', 2, 1, 90],
  [31, 'Poha', 2, 1, 40], [32, 'Upma', 2, 1, 40], [33, 'Idli Sambar', 2, 1, 50],
  [34, 'Masala Dosa', 2, 1, 80], [35, 'Medu Vada', 2, 1, 50], [36, 'Bread Omelette', 2, 0, 50],
  [37, 'Chole Bhature', 2, 1, 90], [38, 'Puri Bhaji', 2, 1, 60],

  [39, 'Veg Thali', 3, 1, 120], [40, 'Special Thali', 3, 1, 180], [41, 'Dal Makhani', 3, 1, 150],
  [42, 'Dal Tadka', 3, 1, 120], [43, 'Paneer Butter Masala', 3, 1, 200], [44, 'Shahi Paneer', 3, 1, 200],
  [45, 'Kadai Paneer', 3, 1, 200], [46, 'Mix Veg', 3, 1, 140], [47, 'Chole Masala', 3, 1, 120],
  [48, 'Rajma Masala', 3, 1, 120], [49, 'Kadhi Pakora', 3, 1, 120], [50, 'Chicken Curry', 3, 0, 220],
  [51, 'Butter Chicken', 3, 0, 260], [52, 'Egg Curry', 3, 0, 140], [53, 'Mutton Curry', 3, 0, 320],

  [54, 'Tandoori Roti', 4, 1, 12], [55, 'Butter Roti', 4, 1, 15], [56, 'Plain Naan', 4, 1, 30],
  [57, 'Butter Naan', 4, 1, 40], [58, 'Garlic Naan', 4, 1, 50], [59, 'Lachha Paratha', 4, 1, 40],
  [60, 'Missi Roti', 4, 1, 25], [61, 'Plain Rice', 4, 1, 70], [62, 'Jeera Rice', 4, 1, 100],
  [63, 'Veg Pulao', 4, 1, 120], [64, 'Veg Biryani', 4, 1, 150], [65, 'Chicken Biryani', 4, 0, 220],

  [66, 'Gulab Jamun', 5, 1, 40], [67, 'Rasgulla', 5, 1, 40], [68, 'Jalebi', 5, 1, 50],
  [69, 'Kaju Katli', 5, 1, 120], [70, 'Besan Ladoo', 5, 1, 60], [71, 'Motichoor Ladoo', 5, 1, 60],
  [72, 'Rasmalai', 5, 1, 70], [73, 'Gajar Halwa', 5, 1, 80], [74, 'Kheer', 5, 1, 60],
  [75, 'Milk Barfi', 5, 1, 80], [76, 'Peda', 5, 1, 60], [77, 'Rabri', 5, 1, 80],

  [78, 'Full Tiffin', 6, 1, 120], [79, 'Half Tiffin', 6, 1, 80], [80, 'Mini Tiffin', 6, 1, 60],
  [81, 'Dal Chawal', 6, 1, 80], [82, 'Rajma Chawal', 6, 1, 90], [83, 'Kadhi Chawal', 6, 1, 90],
  [84, 'Extra Roti', 6, 1, 8], [85, 'Dahi', 6, 1, 30], [86, 'Salad', 6, 1, 30], [87, 'Papad', 6, 1, 10],
];

export const DISHES = RAW.map(([code, name, group, veg, hint]) => ({ code, name, group, veg: !!veg, hint }));
export const DISH_BY_CODE = new Map(DISHES.map(d => [d.code, d]));

// stable slug for the optional picture file assets/dishes/<id>.webp
export function dishId(d) {
  return String(d.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
