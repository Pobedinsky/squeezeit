export default {
  optimizeDeps: { exclude: ['@jsquash/jpeg', '@jsquash/webp', '@jsquash/avif', '@jsquash/jxl'] },
  server: { fs: { allow: ['../..'] } },
};
