local main_road_factor = {
  tertiary = 0.8,
  unclassified = 0.3,
  residential = 0.3,
  living_street = 0.2,
  service = 0.25
}

local function main_road_bias(profile, way, result, data)
  local factor = main_road_factor[data.highway]
  if not factor then
    return
  end
  if result.forward_rate and result.forward_rate > 0 then
    result.forward_rate = result.forward_rate * factor
  end
  if result.backward_rate and result.backward_rate > 0 then
    result.backward_rate = result.backward_rate * factor
  end
end

