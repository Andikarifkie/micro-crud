const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const JWT_SECRET = process.env.JWT_SECRET || 'parking_system_2026';

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access denied' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid token' });
    req.user = user;
    next();
  });
}

// CREATE - Add Vehicle
app.post('/api/vehicles', authenticateToken, async (req, res) => {
  const { plate_number, vehicle_type, brand, color, owner_name } = req.body;
  if (!plate_number || !vehicle_type || !brand || !color || !owner_name) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO vehicles(plate_number, vehicle_type, brand, color, owner_name, user_id)
       VALUES($1, $2, $3, $4, $5, $6) RETURNING *`,
      [plate_number.toUpperCase(), vehicle_type, brand, color, owner_name, req.user.userId]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Vehicle with this plate number already exists' });
    res.status(500).json({ error: 'Failed to add vehicle' });
  }
});

// READ all vehicles
app.get('/api/vehicles', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM vehicles WHERE user_id = $1 ORDER BY is_parked DESC, entry_time DESC', [req.user.userId]);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch vehicles' });
  }
});

// PARK VEHICLE
app.post('/api/vehicles/:id/park', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const { parking_spot } = req.body;
  
  if (!parking_spot) {
    return res.status(400).json({ error: 'Parking spot is required' });
  }

  try {
    // Check if vehicle exists and belongs to user
    const check = await pool.query('SELECT * FROM vehicles WHERE id = $1 AND user_id = $2', [id, req.user.userId]);
    if (check.rows.length === 0) return res.status(404).json({ error: 'Vehicle not found' });
    
    if (check.rows[0].is_parked) return res.status(400).json({ error: 'Vehicle is already parked' });

    const result = await pool.query(
      `UPDATE vehicles SET is_parked = true, parking_spot = $1, entry_time = NOW() 
       WHERE id = $2 RETURNING *`,
      [parking_spot, id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to park vehicle' });
  }
});

// UNPARK VEHICLE
app.post('/api/vehicles/:id/unpark', authenticateToken, async (req, res) => {
  const { id } = req.params;

  try {
    const check = await pool.query('SELECT * FROM vehicles WHERE id = $1 AND user_id = $2', [id, req.user.userId]);
    if (check.rows.length === 0) return res.status(404).json({ error: 'Vehicle not found' });
    
    if (!check.rows[0].is_parked) return res.status(400).json({ error: 'Vehicle is not parked' });

    const result = await pool.query(
      `UPDATE vehicles SET is_parked = false, exit_time = NOW() 
       WHERE id = $1 RETURNING *`,
      [id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to unpark vehicle' });
  }
});

// UPDATE vehicle
app.put('/api/vehicles/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const { plate_number, vehicle_type, brand, color, owner_name } = req.body;
  if (!plate_number || !vehicle_type || !brand || !color || !owner_name) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  try {
    const result = await pool.query(
      `UPDATE vehicles SET plate_number = $1, vehicle_type = $2, brand = $3, color = $4, owner_name = $5
       WHERE id = $6 AND user_id = $7 RETURNING *`,
      [plate_number.toUpperCase(), vehicle_type, brand, color, owner_name, id, req.user.userId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Vehicle not found' });
    res.json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Plate number already exists' });
    res.status(500).json({ error: 'Failed to update vehicle' });
  }
});

// DELETE vehicle
app.delete('/api/vehicles/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query('DELETE FROM vehicles WHERE id = $1 AND user_id = $2 RETURNING id', [id, req.user.userId]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Vehicle not found' });
    res.json({ message: 'Vehicle deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete vehicle' });
  }
});

const PORT = process.env.PORT || 3002;
app.listen(PORT, () => console.log(`🚗 Parking service running on port ${PORT}`));