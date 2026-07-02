const http = require('http')

const request = (method, path, body = null, token = null) => {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'localhost',
      port: 3000,
      path,
      method,
      headers: {
        'Content-Type': 'application/json',
      }
    }
    if (token) options.headers['Authorization'] = `Bearer ${token}`

    const req = http.request(options, (res) => {
      let data = ''
      res.on('data', chunk => data += chunk)
      res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(data) }))
    })

    req.on('error', reject)
    if (body) req.write(JSON.stringify(body))
    req.end()
  })
}

async function run() {
  try {
    console.log('1. GET /api/products')
    console.log(await request('GET', '/api/products'))

    console.log('2. GET /api/products?search=shirt')
    console.log(await request('GET', '/api/products?search=shirt'))

    console.log("3. GET /api/products?search=shirt' OR '1'='1")
    console.log(await request('GET', "/api/products?search=shirt'%20OR%20'1'='1"))

    console.log('4. POST /api/auth/register')
    const registerRes = await request('POST', '/api/auth/register', { email: 'test@example.com', password: 'password123', name: 'Test User' })
    console.log(registerRes)

    console.log('5. POST /api/auth/login')
    const loginRes = await request('POST', '/api/auth/login', { email: 'test@example.com', password: 'password123' })
    console.log(loginRes)
    const token = loginRes.data.token

    console.log('6. GET /api/orders/history')
    console.log(await request('GET', '/api/orders/history', null, token))

    console.log('7. POST /api/cart/checkout')
    const checkoutBody = {
      items: [{ productId: 1, quantity: 1 }],
      couponCode: 'ZUDIO100',
      shippingAddress: '123 Test St'
    }
    console.log(await request('POST', '/api/cart/checkout', checkoutBody, token))

    console.log('8. POST /api/cart/checkout (SAME COUPON)')
    console.log(await request('POST', '/api/cart/checkout', checkoutBody, token))
    
    // create another order to test N+1
    const checkoutBody2 = {
      items: [{ productId: 2, quantity: 2 }],
      shippingAddress: '123 Test St'
    }
    await request('POST', '/api/cart/checkout', checkoutBody2, token)

    console.log('8.5. GET /api/orders/history')
    console.log(await request('GET', '/api/orders/history', null, token))

    console.log('9. GET /api/products (check stock)')
    console.log(await request('GET', '/api/products'))
  } catch(e) {
    console.error(e)
  }
}
run()
