const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const userRepository = require("../repositories/userRepository");

const register = async (name, email, password) => {
  email = email.trim().toLowerCase();

  const existingUser = await userRepository.findByEmail(email);

  if (existingUser) {
    return null;
  }

  const hashedPassword = await bcrypt.hash(password, 12);

  return userRepository.createUser(
    name,
    email,
    hashedPassword
  );
};

const login = async (email, password, keepLoggedIn) => {
  const user = await userRepository.findByEmail(
    email.trim().toLowerCase()
  );

  if (!user || !user.status) {
    return null;
  }

  const validPassword = await bcrypt.compare(
    password,
    user.password
  );

  if (!validPassword) {
    return null;
  }

  if (!Number(user.is_admin) && user.subscription_end_at && new Date(user.subscription_end_at).getTime() <= Date.now()) {
    const error = new Error('Your 30-day subscription has expired. Please contact support to renew.');
    error.code = 'SUBSCRIPTION_EXPIRED';
    throw error;
  }

  const token = jwt.sign(
    { id: user.id },
    process.env.JWT_SECRET,
    { expiresIn: keepLoggedIn ? "7d" : "1h" }
  );

  return {
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      company: user.company,
      designation: user.designation,
      address: user.address,
      city: user.city,
      pin: user.pin,
      credits: user.credits,
      isAdmin: user.is_admin,
      apiKey: user.api_key,
      subscriptionEndAt: user.subscription_end_at,
      subscriptionDaysRemaining: user.is_admin ? null : Math.max(0, Math.ceil((new Date(user.subscription_end_at).getTime()-Date.now())/86400000)),
    },
  };
};

module.exports = { register, login };