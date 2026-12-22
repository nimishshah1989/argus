import base from '/home/user/argus/apps/web/vite.config.ts';
export default {
  ...base,
  root: '/home/user/argus/apps/web',
  preview: {
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: false,
        headers: { host: 'demo.local' },
      },
    },
  },
};
