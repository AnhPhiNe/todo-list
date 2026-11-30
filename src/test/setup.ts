import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// nhánh giao diện được tải lười, lần đầu cần biến đổi mô-đun nên cho chờ lâu hơn mặc định 1 giây
configure({ asyncUtilTimeout: 5000 });
