import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json'
  }
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message =
      error?.response?.data?.message || error?.message || 'Something went wrong';
    return Promise.reject({
      ...error,
      message,
      status: error?.response?.status,
      code: error?.response?.data?.code,
      errors: error?.response?.data?.errors
    });
  }
);
