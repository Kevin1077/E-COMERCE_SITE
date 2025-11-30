var express = require('express');
var router = express.Router();
var productHelpers = require('../helpers/product-helpers');
var db = require('../config/connection')
var collection = require('../config/collections')
var objectId = require('mongodb').ObjectId

const verifyLogin = (req, res, next)=>{
  // Defensive: req.session may be undefined if session middleware isn't applied yet
  if(req && req.session && req.session.admin && req.session.admin.loggedIn){
    return next()
  }
  // redirect to admin login page when admin is not authenticated
  return res.redirect('/admin/login')
}

/* GET users listing. */
router.get('/', function(req, res, next) {
  productHelpers.getAllProducts().then((products)=>{
    console.log(products)
     res.render('admin/view-products', { admin: true, products: products });
  })

 
});
router.get('/add-product',function(req, res){
  res.render('admin/add-product')
})

router.post('/add-product', (req, res) => {
  productHelpers.addProduct(req.body, (id) => {
    let image = req.files.Image;
    image.mv('./public/product-images/' + id + '.jpg', (err) => {
      if (!err) {
        res.render('admin/add-product');
      } else {
        console.log(err);
        res.status(500).send('Image upload failed');
      }
    });
  });
});

router.get('/delete-product/:id',(req,res)=>{
    let proId = req.params.id
    console.log(proId)
    productHelpers.deleteProduct(proId).then((response)=>{
      res.redirect('/admin/')
    })

})

router.get('/edit-product/:id', async (req, res) => {
  try {
    let product = await productHelpers.getProductDetails(req.params.id);
    if (product && product._id) product._id = product._id.toString();
    console.log(product);
    res.render('admin/edit-product', { product });
  } catch (err) {
    console.error('Error fetching product details:', err);
    res.status(500).send('Error fetching product');
  }
});

router.post('/edit-product/:id',(req, res)=>{
  let id=req.params.id
    productHelpers.updateProduct(req.params.id, req.body).then(()=>{
      res.redirect('/admin')
      if(req.files.Image){
        let image = req.files.Image
        image.mv('./public/product-images/' + id + '.jpg')
      }
    }) 
})

router.get('/login',(req, res)=>{
  try{
    if(req && req.session && req.session.admin && req.session.admin.loggedIn){
      return res.redirect('/')
    }
    const loginErr = req && req.session ? req.session.loginErr : false
    if(req && req.session) req.session.loginErr = false
    return res.render('admin/login', { loginErr })
  }catch(e){
    console.error('Error rendering login page', e)
    return res.status(500).render('admin/login', { loginErr: false })
  }
})

router.post('/login',(req, res)=>{
  // Simple admin auth - replace with secure check in production
  const { Email, Password } = req.body || {}
  const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@example.com'
  const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123'
  if(Email === ADMIN_EMAIL && Password === ADMIN_PASSWORD){
    req.session.admin = { loggedIn: true, email: Email }
    return res.redirect('/admin')
  } else {
    if(req && req.session) req.session.loginErr = true
    return res.redirect('/admin/login')
  }
})

// Admin: view all users
router.get('/users', verifyLogin, async (req, res) => {
  try{
    let users = await db.get().collection(collection.USER_COLLECTION).find().toArray()
    // stringify ids for display
    users = users.map(u => ({
      _id: (u._id || '').toString(),
      name: u.name || '',
      Email: u.Email || ''
    }))
    res.render('admin/view-users', { admin: true, users })
  }catch(err){
    console.error('Error fetching users for admin:', err)
    res.status(500).send('Error fetching users')
  }
})

// Admin: view all orders
router.get('/orders', verifyLogin, async (req, res) => {
  try{
    let orders = await db.get().collection(collection.ORDER_COLLECTION).find().toArray()
    // normalize fields for display
    orders = orders.map(o => ({
      _id: (o._id || '').toString(),
      userId: (o.userId || '').toString(),
      totalAmount: o.totalAmount || 0,
      status: o.status || '',
      date: o.date ? o.date.toLocaleString() : ''
    }))
    res.render('admin/view-orders', { admin: true, orders })
  }catch(err){
    console.error('Error fetching orders for admin:', err)
    res.status(500).send('Error fetching orders')
  }
})

// Admin: view orders for a particular user
router.get('/user-orders/:id', verifyLogin, async (req, res) => {
  try{
    const uid = req.params.id
    const user = await db.get().collection(collection.USER_COLLECTION).findOne({_id: new objectId(uid)})
    let orders = await db.get().collection(collection.ORDER_COLLECTION).find({userId: new objectId(uid)}).toArray()
    orders = orders.map(o => ({
      _id: (o._id || '').toString(),
      totalAmount: o.totalAmount || 0,
      status: o.status || '',
      date: o.date ? o.date.toLocaleString() : '',
      productCount: Array.isArray(o.products) ? o.products.length : 0
    }))
    const userSafe = user ? { _id: (user._id||'').toString(), name: user.name||'', Email: user.Email||'', mobile: user.mobile||'' } : { _id: uid }
    res.render('admin/user-orders', { admin:true, user: userSafe, orders })
  }catch(err){
    console.error('Error fetching user orders for admin:', err)
    res.status(500).send('Error fetching user orders')
  }
})

module.exports = router;
