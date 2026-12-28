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
    },
  };
};

module.exports = { register, login };