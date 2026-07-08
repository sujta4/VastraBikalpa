const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
require("dotenv").config();

const Category = require("../models/Category");
const Subcategory = require("../models/Subcategory");
const Blog = require("../models/Blogs");

const domain = process.env.domain;
const uploadDir = path.join(__dirname, "..", "uploads", "Images", "blogs");
fs.mkdirSync(uploadDir, { recursive: true });

const categoriesData = [
  { name: "Men", gendertype: 1, subcats: ["Shirts", "Trousers"] },
  { name: "Women", gendertype: 2, subcats: ["Dresses", "Tops"] },
  { name: "Unisex", gendertype: 3, subcats: ["Footwear", "Accessories"] },
];

const nouns = {
  Shirts: ["Cotton Shirt", "Formal Shirt", "Check Shirt"],
  Trousers: ["Chino Pants", "Denim Jeans", "Cargo Pants"],
  Dresses: ["Maxi Dress", "Floral Dress", "Wrap Dress"],
  Tops: ["Crop Top", "Blouse", "Tank Top"],
  Footwear: ["Sneakers", "Sandals", "Loafers"],
  Accessories: ["Leather Belt", "Sunglasses", "Wrist Watch"],
};

const adjectives = ["Classic", "Modern", "Elegant", "Casual", "Premium", "Slim Fit", "Vintage", "Trendy", "Comfort", "Stylish"];
const colors = ["Red", "Blue", "Black", "White", "Green", "Yellow", "Grey", "Navy", "Maroon", "Beige"];
const bgColors = ["#e07a5f", "#3d405b", "#81b29a", "#f2cc8f", "#264653", "#2a9d8f", "#e9c46a", "#f4a261", "#e76f51", "#6d597a"];

function rand(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
function pick(arr) {
  return arr[rand(0, arr.length - 1)];
}

async function makePlaceholderImage(text, bg, filename) {
  const svg = `<svg width="800" height="800">
    <rect width="100%" height="100%" fill="${bg}"/>
    <text x="50%" y="50%" font-size="42" font-family="Arial" fill="white" text-anchor="middle" dominant-baseline="middle">${text}</text>
  </svg>`;
  await sharp(Buffer.from(svg)).jpeg().toFile(path.join(uploadDir, filename));
}

async function main() {
  await mongoose.connect(process.env.DATABASEURL);

  const catMap = {};
  const subMap = {};
  for (const c of categoriesData) {
    let cat = await Category.findOne({ categoryName: c.name });
    if (!cat) {
      cat = await Category.create({ categoryName: c.name, displayOrder: 0, active: true, showTop: true });
    }
    catMap[c.name] = cat;
    subMap[c.name] = [];
    for (const s of c.subcats) {
      let sub = await Subcategory.findOne({ subCategoryName: s, categoryId: cat._id });
      if (!sub) sub = await Subcategory.create({ subCategoryName: s, categoryId: cat._id });
      subMap[c.name].push(sub);
    }
  }

  const products = [];
  for (let i = 1; i <= 50; i++) {
    const cat = categoriesData[i % categoriesData.length];
    const subcatName = pick(cat.subcats);
    const sub = subMap[cat.name].find((s) => s.subCategoryName === subcatName);
    const noun = pick(nouns[subcatName]);
    const title = `${pick(adjectives)} ${noun}`;
    const bg = pick(bgColors);
    const filename = `seed-${Date.now()}-${i}.jpg`;
    await makePlaceholderImage(title, bg, filename);
    const imageUrl = domain + `uploads/Images/blogs/${filename}`;

    products.push({
      categoryId: catMap[cat.name]._id,
      subcategoryId: sub._id,
      title,
      categoryName: cat.name,
      subcategoryName: sub.subCategoryName,
      description: `${title} - premium quality fabric, comfortable fit, perfect for everyday wear. Style: ${subcatName}.`,
      like: true,
      likeId: [],
      comment: [],
      price: rand(499, 4999),
      discount: pick([0, 5, 10, 15, 20, 25, 30]),
      maxQuantity: rand(10, 100),
      gendertype: cat.gendertype,
      productcolor: [...new Set([pick(colors), pick(colors)])],
      address: "Kathmandu, Nepal",
      phNumber: rand(9800000000, 9849999999),
      image: [imageUrl],
    });
  }

  await Blog.insertMany(products);
  console.log(`Inserted ${products.length} products`);
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
