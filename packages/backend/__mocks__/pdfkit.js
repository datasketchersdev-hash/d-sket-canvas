// Jest manual mock for pdfkit (not installed in dev environment)
const mockPdfInstance = {
  pipe: jest.fn().mockReturnThis(),
  addPage: jest.fn().mockReturnThis(),
  fontSize: jest.fn().mockReturnThis(),
  font: jest.fn().mockReturnThis(),
  fillColor: jest.fn().mockReturnThis(),
  text: jest.fn().mockReturnThis(),
  moveDown: jest.fn().mockReturnThis(),
  image: jest.fn().mockReturnThis(),
  end: jest.fn(),
  on: jest.fn(function (event, cb) {
    if (event === 'end') setTimeout(cb, 0);
    return this;
  }),
};

const PDFDocument = jest.fn().mockImplementation(() => mockPdfInstance);
module.exports = PDFDocument;
