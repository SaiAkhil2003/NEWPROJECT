const { getSettings } = require("../settings/service");

function getFacility() {
  const settings = getSettings();

  return {
    id: "facility-1",
    name: settings.facility.name,
    residentCount: settings.facility.residentCount
  };
}

module.exports = {
  getFacility
};
